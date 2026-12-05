import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEADLOCK_BUSY_MESSAGE } from "@/lib/db-deadlock";
import { enqueuePublishJobsForOrg } from "./publish-enqueue.server";

const ORG = "11111111-1111-4111-8111-111111111111";
const PROPERTY = "22222222-2222-4222-8222-222222222222";
const PORTALS = ["storia", "clickimob", "vdi"];

type Job = { portal: string; status: "queued" | "running" | "done"; resend: boolean; sentVersion: number | null };

/**
 * Model în memorie al cozii, cu regulile din migrarea 0382: o singură intrare
 * activă pe portal, job în curs marcat pentru retrimitere, iar la final workerul
 * creează actualizarea cerută. `deadlocks` simulează răspunsuri 40P01.
 */
function fakeQueue(options: { deadlocks?: number } = {}) {
  const jobs: Job[] = [];
  let version = 1;
  let deadlocks = options.deadlocks ?? 0;
  const rpcCalls: { _jobs: { portal_key: string }[] }[] = [];
  const admin = {
    from: () => ({ select: () => ({ eq: () => ({ eq: async () => ({ data: PORTALS.map((portal_key) => ({ portal_key, enabled: true, imobiliare_mode: null, promoted: false })) }) }) }) }),
    rpc: async (_name: string, args: { _jobs: { portal_key: string; enabled: boolean }[] }) => {
      rpcCalls.push(args);
      if (deadlocks > 0) { deadlocks -= 1; return { data: null, error: { code: "40P01", message: "deadlock detected" } }; }
      const keys: string[] = [];
      for (const wanted of args._jobs) {
        const active = jobs.find((j) => j.portal === wanted.portal_key && j.status !== "done");
        if (!active) jobs.push({ portal: wanted.portal_key, status: "queued", resend: false, sentVersion: null });
        else if (active.status === "running") active.resend = true;
        keys.push(wanted.portal_key);
      }
      return { data: keys, error: null };
    },
  };
  return {
    admin, jobs, rpcCalls,
    save: () => { version += 1; },
    version: () => version,
    start: (portal: string) => { const j = jobs.find((x) => x.portal === portal && x.status === "queued"); if (j) { j.status = "running"; j.sentVersion = version; } },
    finish: (portal: string) => {
      const j = jobs.find((x) => x.portal === portal && x.status === "running");
      if (!j) return;
      j.status = "done";
      if (j.resend) jobs.push({ portal, status: "queued", resend: false, sentVersion: null });
    },
    active: (portal: string) => jobs.filter((j) => j.portal === portal && j.status !== "done"),
    lastSent: (portal: string) => jobs.filter((j) => j.portal === portal && j.sentVersion !== null).at(-1)?.sentVersion ?? null,
  };
}

function enqueue(queue: ReturnType<typeof fakeQueue>) {
  return enqueuePublishJobsForOrg({
    organizationId: ORG, superadmin: true, actorId: "33333333-3333-4333-8333-333333333333",
    data: { propertyId: PROPERTY, selections: PORTALS.map((portalId) => ({ portalId, enabled: true })), syncExisting: true },
    loadAdmin: async () => queue.admin,
    activatedPortalIds: async () => new Set(PORTALS),
    fromSchedule: true,
    deadlockRetry: { sleep: async () => undefined, random: () => 0.5 },
  });
}

describe("salvare + „Publică” pe aceeași proprietate", () => {
  it("rulate simultan: niciun 40P01 la utilizator, un singur job activ pe portal, toate portalurile ajung actualizate", async () => {
    const queue = fakeQueue({ deadlocks: 1 });
    const first = await enqueue(queue);
    expect(first.results.every((r) => r.queued)).toBe(true);
    // Workerul a pornit deja două portaluri cu datele vechi; al treilea încă așteaptă.
    queue.start("clickimob");
    queue.start("storia");
    queue.save();

    const [again, twice] = await Promise.all([enqueue(queue), enqueue(queue)]);
    for (const out of [again, twice]) {
      expect(out.results.map((r) => r.message).filter(Boolean)).toEqual([]);
      expect(out.results.every((r) => r.queued)).toBe(true);
    }
    for (const portal of PORTALS) expect(queue.active(portal)).toHaveLength(1);

    // Coada se golește: joburile în curs se termină, apoi pleacă retrimiterile.
    for (let round = 0; round < 3; round += 1) for (const portal of PORTALS) { queue.start(portal); queue.finish(portal); }
    for (const portal of PORTALS) {
      expect(queue.active(portal)).toHaveLength(0);
      expect(queue.lastSent(portal)).toBe(queue.version());
    }
  });

  it("40P01 la prima încercare: a doua reușește și utilizatorul nu vede nimic", async () => {
    const queue = fakeQueue({ deadlocks: 1 });
    const out = await enqueue(queue);
    expect(queue.rpcCalls).toHaveLength(2);
    expect(out.results).toHaveLength(PORTALS.length);
    expect(out.results.every((r) => r.queued && r.message === null)).toBe(true);
  });

  it("toate încercările eșuează: mesajul în română, fără textul bazei de date", async () => {
    const queue = fakeQueue({ deadlocks: 99 });
    const out = await enqueue(queue);
    expect(queue.rpcCalls).toHaveLength(4);
    expect(new Set(out.results.map((r) => r.message))).toEqual(new Set([DEADLOCK_BUSY_MESSAGE]));
    expect(out.results.some((r) => r.queued)).toBe(false);
    expect(JSON.stringify(out)).not.toMatch(/deadlock/i);
  });

  it("trimite portalurile în aceeași ordine la fiecare apel", async () => {
    const queue = fakeQueue();
    await enqueue(queue);
    expect(queue.rpcCalls[0]?._jobs.map((j) => j.portal_key)).toEqual([...PORTALS].sort());
  });
});

describe("ordinea de blocare din baza de date (migrarea 0382)", () => {
  const sql = readFileSync("drizzle/migrations/0382_publish_enqueue_lock_order.sql", "utf8");
  it("blochează întâi proprietatea, apoi publicările și joburile ordonate după portal", () => {
    const property = sql.indexOf("FROM public.properties WHERE id = _property AND organization_id = _org FOR NO KEY UPDATE");
    const publications = sql.indexOf("ORDER BY pp.portal_key FOR NO KEY UPDATE OF pp");
    const jobs = sql.indexOf("INSERT INTO public.portal_publish_jobs");
    expect(property).toBeGreaterThan(-1);
    expect(publications).toBeGreaterThan(property);
    expect(jobs).toBeGreaterThan(publications);
    expect(sql).toContain("ORDER BY x.portal_key\n    ON CONFLICT (property_id, portal_key) WHERE status IN ('queued','running') DO NOTHING");
    expect(sql).toContain("ORDER BY j.portal_key FOR UPDATE OF j");
  });
  it("jobul în curs este marcat pentru retrimitere, fără dublură", () => {
    expect(sql).toContain("SET contact_update_requested_by = _actor");
    expect(sql).toContain("busy.status = 'running'");
    expect(sql).toContain("RETURN _keys || _covered");
  });
});
