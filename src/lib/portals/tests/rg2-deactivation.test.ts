/**
 * RG2 — dezactivarea unui portal cu anunțuri publicate, reîncercarea retragerilor eșuate și textele ferestrelor.
 * Baza de date este în memorie: nimic real nu se retrage, nu se reîncearcă și nu se dezactivează.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BULK_RETRY_LABEL, DEACTIVATE_AFTER_WITHDRAW_KEY, DEACTIVATION_TEXT, PORTAL_DEACTIVATED_NO_CONNECTION,
  deactivationLines, isDeactivatedWithdrawFailure, pendingDeactivation,
} from "@/lib/portals/deactivated-withdraw";
import { buildBulkActivity } from "@/lib/portals/bulk-progress";

type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
const rpcCalls: { name: string; params: unknown }[] = [];
let failCount = false;

function from(table: string) {
  const filters: ((row: Row) => boolean)[] = [];
  let patch: Row | null = null;
  let head = false;
  let single = false;
  const rows = () => (db[table] ?? []).filter((row) => filters.every((test) => test(row)));
  const run = () => {
    if (failCount && head) return { data: null, count: null, error: { message: "citire eșuată" } };
    const hit = rows();
    if (patch) for (const row of hit) Object.assign(row, patch);
    return { data: single ? (hit[0] ?? null) : head ? null : hit, count: hit.length, error: null };
  };
  const q: Record<string, unknown> = {
    select: (_columns?: string, options?: { head?: boolean }) => { if (options?.head) head = true; return q; },
    update: (row: Row) => { patch = row; return q; },
    eq: (key: string, value: unknown) => { filters.push((row) => row[key] === value); return q; },
    gt: (key: string, value: string) => { filters.push((row) => String(row[key]) > value); return q; },
    in: (key: string, values: unknown[]) => { filters.push((row) => values.includes(row[key])); return q; },
    order: () => q, range: () => q, limit: () => q,
    maybeSingle: async () => { single = true; return run(); },
    then: (resolve: (value: unknown) => unknown) => resolve(run()),
  };
  return q;
}
const admin = { from, rpc: async (name: string, params?: unknown) => { rpcCalls.push({ name, params }); return { data: null, error: null }; } };

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: admin }));
vi.mock("@/lib/portals/paginated-read.server", () => ({ readPortalRows: async (query: () => PromiseLike<{ data: unknown }>) => ({ data: (await query()).data ?? [] }) }));
const feedNow = vi.fn(async () => ({ processed: 0, withdrawn: 0 }));
vi.mock("@/lib/portals/bulk.server", () => ({ realPortalBulkDeps: async () => ({}), runAgencyFeedNow: feedNow }));

const ORG = "org-1";
const USER = "user-1";
const publication = (propertyId: string, portal: string, enabled = true): Row => ({ organization_id: ORG, property_id: propertyId, portal_key: portal, enabled });
const connection = (portal: string, settings: Row = { allow_live: true }): Row => ({ organization_id: ORG, portal, activated: true, settings });
const item = (over: Row): Row => ({
  id: String(over["id"]), job_id: "job-1", property_id: "p1", portal_key: "lacheie", enabled: false, status: "failed", attempts: 3, message: null,
  "portal_bulk_jobs.organization_id": ORG, "portal_bulk_jobs.requested_by": USER, "portal_bulk_jobs.created_at": new Date().toISOString(), ...over,
});

let started: { propertyId: string; portalId: string; enabled: boolean }[] = [];
const deactivated: { organizationId: string; portalId: string; actorId: string }[] = [];
const deps = {
  // Coada de grup simulată: retragerile intră în așteptare, ca în `start_portal_bulk_job`.
  startWithdrawals: async (items: { propertyId: string; portalId: string; enabled: false }[]) => {
    started = items;
    for (const [index, entry] of items.entries()) (db["portal_bulk_items"] ??= []).push(item({ id: `q${index}`, job_id: "job-new", property_id: entry.propertyId, portal_key: entry.portalId, status: "queued", attempts: 0 }));
    return { jobIds: ["job-new"], queued: items.length };
  },
  deactivate: async (input: { organizationId: string; portalId: string; actorId: string }) => {
    deactivated.push(input);
    const row = (db["portal_connections"] ?? []).find((entry) => entry["portal"] === input.portalId);
    if (row) { row["activated"] = false; row["settings"] = { allow_live: false }; }
  },
};
/** Lucrătorul cozii, simulat: retragerile reușite debifează anunțul; cele din `failing` eșuează. */
function workQueue(failing: string[] = []) {
  for (const row of db["portal_bulk_items"] ?? []) {
    if (row["status"] !== "queued") continue;
    const failed = failing.includes(String(row["property_id"]));
    row["status"] = failed ? "failed" : "ok";
    row["message"] = failed ? `La Cheie: ${PORTAL_DEACTIVATED_NO_CONNECTION}` : null;
    if (!failed) for (const tick of db["portal_publications"] ?? []) if (tick["property_id"] === row["property_id"] && tick["portal_key"] === row["portal_key"]) tick["enabled"] = false;
  }
}

beforeEach(() => {
  for (const key of Object.keys(db)) delete db[key];
  db["portal_publications"] = [publication("p1", "lacheie"), publication("p2", "lacheie"), publication("p3", "lacheie"), publication("p9", "locuit"), publication("p4", "lacheie", false)];
  db["portal_connections"] = [connection("lacheie"), connection("locuit")];
  db["portal_bulk_items"] = [];
  rpcCalls.length = 0; started = []; deactivated.length = 0; failCount = false; feedNow.mockClear();
});

describe("RG2 dezactivarea unui portal cu anunțuri publicate", () => {
  it("serverul dă numărul anunțurilor publicate și al retragerilor în curs", async () => {
    const { loadPortalDeactivationPreview } = await import("@/lib/portals/portal-deactivation.server");
    db["portal_bulk_items"] = [item({ id: "a", status: "queued", property_id: "p1" }), item({ id: "b", status: "ok", property_id: "p2" }), item({ id: "c", status: "queued", enabled: true })];
    expect(await loadPortalDeactivationPreview(admin, { organizationId: ORG, portalId: "lacheie" })).toEqual({ portalId: "lacheie", name: "La Cheie", published: 3, withdrawing: 1, readsOwnList: false, pending: false });
    const feed = await loadPortalDeactivationPreview(admin, { organizationId: ORG, portalId: "locuit" });
    expect(feed).toMatchObject({ published: 1, withdrawing: 0, readsOwnList: true });
  });

  it("o numărătoare eșuată este eroare, nu „niciun anunț”", async () => {
    const { loadPortalDeactivationPreview } = await import("@/lib/portals/portal-deactivation.server");
    failCount = true;
    await expect(loadPortalDeactivationPreview(admin, { organizationId: ORG, portalId: "lacheie" })).rejects.toThrow(/nu a putut fi citit/);
  });

  it("„Retrage anunțurile, apoi dezactivează”: retragerile pleacă în coadă, portalul rămâne activ până la ultima reușită, apoi se dezactivează singur", async () => {
    const server = await import("@/lib/portals/portal-deactivation.server");
    const out = await server.withdrawThenDeactivatePortal(admin, deps, { organizationId: ORG, portalId: "lacheie", userId: USER });
    expect(out).toEqual({ deactivated: false, queued: 3, jobIds: ["job-new"] });
    expect(started).toEqual(["p1", "p2", "p3"].map((propertyId) => ({ propertyId, portalId: "lacheie", enabled: false })));
    const row = db["portal_connections"]?.find((entry) => entry["portal"] === "lacheie");
    expect(row?.["activated"]).toBe(true);
    expect(pendingDeactivation(row?.["settings"])?.by).toBe(USER);
    expect(deactivated).toEqual([]);
    // Una dintre retrageri eșuează: portalul rămâne activ, ca retragerea să poată fi reîncercată.
    workQueue(["p3"]);
    expect(await server.completePendingDeactivations(admin, deps, ORG)).toEqual([]);
    expect(deactivated).toEqual([]);
    // După reîncercarea reușită, dezactivarea vine singură, în numele celui care a cerut-o.
    for (const entry of db["portal_bulk_items"] ?? []) if (entry["status"] === "failed") entry["status"] = "queued";
    expect(await server.completePendingDeactivations(admin, deps, ORG)).toEqual([]);
    workQueue();
    expect(await server.completePendingDeactivations(admin, deps, ORG)).toEqual(["lacheie"]);
    expect(deactivated).toEqual([{ organizationId: ORG, portalId: "lacheie", actorId: USER }]);
    // Celălalt portal al agenției nu este atins, iar a doua trecere nu mai face nimic.
    expect(db["portal_connections"]?.find((entry) => entry["portal"] === "locuit")?.["activated"]).toBe(true);
    expect(await server.completePendingDeactivations(admin, deps, ORG)).toEqual([]);
    expect(deactivated).toHaveLength(1);
  });

  it("portal care citește singur lista: anunțurile ies din listă pe loc și portalul se dezactivează imediat", async () => {
    const server = await import("@/lib/portals/portal-deactivation.server");
    const instant = { ...deps, startWithdrawals: async (items: { propertyId: string; portalId: string; enabled: false }[]) => { const result = await deps.startWithdrawals(items); workQueue(); return result; } };
    const out = await server.withdrawThenDeactivatePortal(admin, instant, { organizationId: ORG, portalId: "locuit", userId: USER });
    expect(out).toMatchObject({ deactivated: true, queued: 1 });
    expect(deactivated).toEqual([{ organizationId: ORG, portalId: "locuit", actorId: USER }]);
  });

  it("fără anunțuri publicate și fără retrageri în curs, portalul se dezactivează pe loc", async () => {
    const server = await import("@/lib/portals/portal-deactivation.server");
    db["portal_publications"] = [];
    const out = await server.withdrawThenDeactivatePortal(admin, deps, { organizationId: ORG, portalId: "lacheie", userId: USER });
    expect(out).toEqual({ deactivated: true, queued: 0, jobIds: [] });
    expect(started).toEqual([]);
  });

  it("„Dezactivează acum” și orice activare încheie așteptarea: nota dispare din setările conexiunii", async () => {
    const source = (await import("node:fs")).readFileSync("src/lib/portals.functions.ts", "utf8");
    const core = source.slice(source.indexOf("export async function applyPortalActivationForOrg"));
    expect(core.slice(0, core.indexOf("portal_connections\").upsert"))).toContain("delete settings[(await import(\"@/lib/portals/deactivated-withdraw\")).DEACTIVATE_AFTER_WITHDRAW_KEY]");
    expect(DEACTIVATE_AFTER_WITHDRAW_KEY).toBe("deactivate_after_withdraw");
  });

  it("lucrătorul cozii verifică dezactivările în așteptare după fiecare agenție lucrată", async () => {
    const source = (await import("node:fs")).readFileSync("src/lib/portals/bulk.server.ts", "utf8");
    expect(source.match(/await deps\.afterAgency\?\.\(organizationId\)/g)).toHaveLength(2);
    expect(source).toContain("completePendingDeactivations(supabaseAdmin as never, { deactivate: realDeactivate }, organizationId)");
  });

  it("textele ferestrei: numărul, cele două alegeri și avertizarea; la portalurile care citesc singure lista, ce se întâmplă cu adevărat", () => {
    const push = deactivationLines({ portalId: "lacheie", name: "La Cheie", published: 99, withdrawing: 2, readsOwnList: false, pending: false });
    expect(push[0]).toBe("Ai 99 de anunțuri publicate pe La Cheie.");
    expect(push[1]).toBe("2 retrageri sunt încă în curs pe acest portal.");
    expect(push.join(" ")).toContain("„Retrage anunțurile, apoi dezactivează” cere portalului retragerea fiecărui anunț și dezactivează portalul singur, după ultima retragere reușită.");
    expect(push.join(" ")).toContain("„Dezactivează acum” oprește numai publicările: anunțurile pot rămâne vizibile pe portal până le retragi.");
    const feed = deactivationLines({ portalId: "locuit", name: "Locuit.ro", published: 1, withdrawing: 0, readsOwnList: true, pending: false });
    expect(feed[0]).toBe("Ai un anunț publicat pe Locuit.ro.");
    expect(feed.join(" ")).toContain("Locuit.ro citește singur lista de anunțuri din Habitoo.");
    expect(feed.join(" ")).toContain("portalul nu mai primește niciun anunț al agenției și le scoate la următoarea lui citire, dar bifele rămân salvate în Habitoo.");
    expect(feed.join(" ")).not.toContain("pot rămâne vizibile");
    expect(deactivationLines({ portalId: "lacheie", name: "La Cheie", published: 0, withdrawing: 0, readsOwnList: false, pending: false })).toEqual([DEACTIVATION_TEXT.plain]);
    expect(deactivationLines({ portalId: "x", name: "X", published: 5, withdrawing: 0, readsOwnList: false, pending: false })[0]).toBe("Ai 5 anunțuri publicate pe X.");
    expect([DEACTIVATION_TEXT.withdrawFirst, DEACTIVATION_TEXT.now]).toEqual(["Retrage anunțurile, apoi dezactivează", "Dezactivează acum"]);
  });
});

describe("RG2 „Reîncearcă cele eșuate”", () => {
  it("se pot reîncerca numai retragerile eșuate pentru că portalul era dezactivat", () => {
    expect(isDeactivatedWithdrawFailure("Portalul nu a întors un rezultat.")).toBe(true);
    expect(isDeactivatedWithdrawFailure(`Vrexa: ${PORTAL_DEACTIVATED_NO_CONNECTION}`)).toBe(true);
    expect(isDeactivatedWithdrawFailure("Cont suspendat la portal.")).toBe(false);
    expect(isDeactivatedWithdrawFailure(null)).toBe(false);
    expect(BULK_RETRY_LABEL).toBe("Reîncearcă cele eșuate");
    const activity = buildBulkActivity({
      latest: "2027-01-02T10:00:00Z",
      directions: [{ enabled: false, total: 99, pending: 0, started: true }, { enabled: true, total: 4, pending: 0, started: true }],
      portals: [{ enabled: false, portal_key: "vrexa", ok: 40, failed: 59, skipped: 0, pending: 0 }, { enabled: true, portal_key: "vrexa", ok: 0, failed: 4, skipped: 0, pending: 0 }],
      reasons: [
        { enabled: false, portal_key: "vrexa", status: "failed", message: "Portalul nu a întors un rezultat.", count: 57 },
        { enabled: false, portal_key: "vrexa", status: "failed", message: "Cont suspendat la portal.", count: 2 },
        { enabled: true, portal_key: "vrexa", status: "failed", message: "Portalul nu a întors un rezultat.", count: 4 },
      ],
    }, (id) => id);
    expect(activity.actions.map((action) => [action.enabled, action.retryable])).toEqual([[false, 57], [true, 0]]);
  });

  it("reîncercarea repune în coadă aceleași elemente, numai ale utilizatorului, fără dubluri și fără alte eșecuri", async () => {
    const { retryDeactivatedBulkFailuresCore } = await import("@/lib/portals/bulk-start.server");
    db["portal_bulk_items"] = [
      item({ id: "1", property_id: "p1", message: "Portalul nu a întors un rezultat." }),
      item({ id: "2", property_id: "p2", message: `La Cheie: ${PORTAL_DEACTIVATED_NO_CONNECTION}` }),
      item({ id: "3", property_id: "p3", message: "Cont suspendat la portal." }),
      item({ id: "4", property_id: "p4", message: "Portalul nu a întors un rezultat.", "portal_bulk_jobs.requested_by": "alt-utilizator" }),
      item({ id: "5", property_id: "p5", message: "Portalul nu a întors un rezultat.", enabled: true }),
      item({ id: "6", property_id: "p6", message: "Portalul nu a întors un rezultat." }),
      item({ id: "7", property_id: "p6", job_id: "job-2", status: "queued", message: null }),
      item({ id: "8", property_id: "p8", message: "Portalul nu a întors un rezultat.", "portal_bulk_jobs.created_at": "2020-01-01T00:00:00Z" }),
    ];
    const out = await retryDeactivatedBulkFailuresCore({ organizationId: ORG, userId: USER });
    expect(out).toEqual({ retried: 2 });
    const status = Object.fromEntries((db["portal_bulk_items"] ?? []).map((row) => [row["id"], row["status"]]));
    expect(status).toEqual({ 1: "queued", 2: "queued", 3: "failed", 4: "failed", 5: "failed", 6: "failed", 7: "queued", 8: "failed" });
    expect(db["portal_bulk_items"]?.[0]).toMatchObject({ attempts: 0, message: null });
    expect(rpcCalls.map((call) => call.name)).toEqual(["portal_bulk_refresh_job", "portal_bulk_arm"]);
    expect(feedNow).toHaveBeenCalledTimes(1);
    // A doua apăsare nu mai găsește nimic: nimic nu se trimite de două ori.
    rpcCalls.length = 0;
    expect(await retryDeactivatedBulkFailuresCore({ organizationId: ORG, userId: USER })).toEqual({ retried: 0 });
    expect(rpcCalls).toEqual([]);
  });
});
