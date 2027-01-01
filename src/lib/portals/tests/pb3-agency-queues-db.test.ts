// PB3 — fiecare agenție are propria coadă de publicare și retragere în grup, pe migrările reale (PGlite):
// cozi lucrate în paralel, o singură execuție pe agenție, execuție căzută, rotație peste limita de agenții,
// limita comună a unui portal și rândul agențiilor în coada publicărilor obișnuite. Date inventate, fără apeluri.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildBulkActivity } from "@/lib/portals/bulk-progress";
import { BULK_PARALLEL_AGENCIES, BULK_PARALLEL_PROPERTIES, createFairBulkGate, runPortalBulkTick, type BulkProcessDeps } from "@/lib/portals/bulk.server";
import { activate, admin, all, deps, okApply, one, openBulkDb, ORG_A, ORG_B, orgId, pg, properties, PUSH, resetBulkDb, SHARED, start, statuses, tick, USER_A, USER_B, userId } from "./bulk-queue-db";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const WORKER_X = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
/** Agenția unui anunț inventat, din baza de test. */
const orgOf = async () => new Map((await all<{ id: string; organization_id: string }>(`SELECT id, organization_id FROM properties`)).map((row) => [row.id, row.organization_id]));
const doneAt = async (org: string) => Number((await one<{ ms: string }>(`SELECT (extract(epoch from max(i.finished_at)) * 1000)::bigint AS ms FROM portal_bulk_items i JOIN portal_bulk_jobs j ON j.id = i.job_id WHERE j.organization_id = $1`, [org])).ms);

beforeAll(async () => { await openBulkDb(); });
afterAll(async () => { await pg.close(); });
beforeEach(async () => { await resetBulkDb(); });

describe("PB3 — cozi separate, lucrate în paralel", () => {
  it("agenția A cu 500 de elemente și B cu 50: B termină fără să aștepte după A", async () => {
    const big = await properties(ORG_A, "a", 500), small = await properties(ORG_B, "b", 50);
    await tick(big, ORG_A, PUSH); await tick(small, ORG_B, PUSH);
    await start(ORG_A, USER_A, big, PUSH, false);
    await start(ORG_B, USER_B, small, PUSH, false);
    const orgs = await orgOf();
    let doneA = 0, doneB = 0, doneAWhenBFinished = -1;
    const apply = vi.fn<BulkProcessDeps["apply"]>(async (input) => {
      await wait(2);
      if (orgs.get(input.propertyId) === ORG_A) doneA += 1;
      else { doneB += 1; if (doneB === 50) doneAWhenBFinished = doneA; }
      return input.selections.map((selection) => ({ portalId: selection.portalId, ok: true, message: "Retras." }));
    });
    const began = Date.now();
    await runPortalBulkTick(admin as never, deps(apply), { maxProperties: 1_000, budgetMs: 120_000 });
    const [tookA, tookB] = [await doneAt(ORG_A) - began, await doneAt(ORG_B) - began];
    console.info(`PB3 durate: A (500 de elemente) ${Math.round(tookA)} ms, B (50 de elemente) ${Math.round(tookB)} ms; la sfârșitul lui B, A avea ${doneAWhenBFinished} din 500`);
    expect(await statuses()).toEqual({ ok: 550 });
    expect(apply).toHaveBeenCalledTimes(550);
    // B nu a stat după A: a terminat când A era abia la început.
    expect(doneAWhenBFinished).toBeGreaterThanOrEqual(0);
    expect(doneAWhenBFinished).toBeLessThan(150);
    expect(tookB).toBeLessThan(tookA / 2);
  });

  it("portal lent la A: B nu este afectată", async () => {
    const slow = await properties(ORG_A, "a", 12), quick = await properties(ORG_B, "b", 50);
    await tick(slow, ORG_A, PUSH); await tick(quick, ORG_B, PUSH);
    await start(ORG_A, USER_A, slow, PUSH, false);
    await start(ORG_B, USER_B, quick, PUSH, false);
    const orgs = await orgOf();
    const apply = vi.fn<BulkProcessDeps["apply"]>(async (input) => {
      await wait(orgs.get(input.propertyId) === ORG_A ? 250 : 2);
      return input.selections.map((selection) => ({ portalId: selection.portalId, ok: true, message: "Retras." }));
    });
    const began = Date.now();
    await runPortalBulkTick(admin as never, deps(apply), { maxProperties: 1_000, budgetMs: 120_000 });
    const [tookA, tookB] = [await doneAt(ORG_A) - began, await doneAt(ORG_B) - began];
    console.info(`PB3 durate cu portal lent la A (250 ms pe apel): A (12 elemente) ${Math.round(tookA)} ms, B (50 de elemente) ${Math.round(tookB)} ms`);
    expect(await statuses()).toEqual({ ok: 62 });
    // A are nevoie de cel puțin 6 runde a câte 250 ms (două apeluri deodată pe portal); B a terminat mult înainte.
    expect(tookA).toBeGreaterThanOrEqual(1_400);
    expect(tookB).toBeLessThan(tookA / 2);
  });

  it("erori repetate la A: B termină, iar elementele lui A rămân pentru reîncercare", async () => {
    const bad = await properties(ORG_A, "a", 6), good = await properties(ORG_B, "b", 6);
    await tick(bad, ORG_A, PUSH); await tick(good, ORG_B, PUSH);
    await start(ORG_A, USER_A, bad, PUSH, false);
    await start(ORG_B, USER_B, good, PUSH, false);
    const orgs = await orgOf();
    const apply = vi.fn<BulkProcessDeps["apply"]>(async (input) => input.selections.map((selection) => (orgs.get(input.propertyId) === ORG_A
      ? { portalId: selection.portalId, ok: false, message: "Portalul este indisponibil temporar.", httpStatus: 503 }
      : { portalId: selection.portalId, ok: true, message: "Retras." })));
    await runPortalBulkTick(admin as never, deps(apply), { maxProperties: 100, budgetMs: 60_000 });
    expect(await one(`SELECT status FROM portal_bulk_jobs WHERE organization_id = $1`, [ORG_B])).toEqual({ status: "done" });
    expect(await statuses(`job_id IN (SELECT id FROM portal_bulk_jobs WHERE organization_id = '${ORG_A}')`)).toEqual({ queued: 6 });
    // Cât așteaptă reîncercarea, agenția A nu ocupă niciun loc.
    expect((await admin.rpc("portal_bulk_claim_agencies", { _worker: WORKER_X, _limit: 5, _ttl_seconds: 60, _max_active: 5 })).data).toEqual([]);
  });
});

describe("PB3 — o singură execuție pe agenție", () => {
  it("două porniri simultane nu lucrează aceeași coadă și nu repetă niciun anunț", async () => {
    const ids = await properties(ORG_A, "a", 60);
    await tick(ids, ORG_A, PUSH);
    await start(ORG_A, USER_A, ids, PUSH, false);
    let running = 0, peak = 0;
    const apply = vi.fn<BulkProcessDeps["apply"]>(async (input) => {
      running += 1; peak = Math.max(peak, running);
      await wait(4);
      running -= 1;
      return input.selections.map((selection) => ({ portalId: selection.portalId, ok: true, message: "Retras." }));
    });
    await Promise.all([
      runPortalBulkTick(admin as never, deps(apply), { maxProperties: 1_000, budgetMs: 60_000 }),
      runPortalBulkTick(admin as never, deps(apply), { maxProperties: 1_000, budgetMs: 60_000 }),
    ]);
    expect(apply).toHaveBeenCalledTimes(60);
    expect(new Set(apply.mock.calls.map(([input]) => input.propertyId)).size).toBe(60);
    // Două execuții pe aceeași coadă ar fi dus la mai multe anunțuri deodată decât lucrează una singură.
    expect(peak).toBeLessThanOrEqual(BULK_PARALLEL_PROPERTIES);
    expect(await statuses()).toEqual({ ok: 60 });
    expect(await all(`SELECT 1 FROM portal_bulk_jobs WHERE lease_until IS NOT NULL`)).toEqual([]);
  });

  it("a doua preluare a aceleiași cozi nu primește nimic cât prima o ține", async () => {
    const ids = await properties(ORG_A, "a", 3);
    await start(ORG_A, USER_A, ids, PUSH, false);
    const claim = (worker: string) => admin.rpc("portal_bulk_claim_agencies", { _worker: worker, _limit: 1, _ttl_seconds: 60, _max_active: 4 });
    expect((await claim(WORKER_X)).data).toEqual([{ organization_id: ORG_A, pending: 3 }]);
    expect((await claim("ffffffff-ffff-4fff-8fff-ffffffffffff")).data).toEqual([]);
    expect((await admin.rpc("portal_bulk_lease_renew", { _org: ORG_A, _worker: "ffffffff-ffff-4fff-8fff-ffffffffffff", _ttl_seconds: 60 })).data).toBe(false);
    expect((await admin.rpc("portal_bulk_lease_renew", { _org: ORG_A, _worker: WORKER_X, _ttl_seconds: 60 })).data).toBe(true);
  });

  it("execuție căzută: nu blochează altă agenție, iar coada ei se reia singură după expirarea blocării", async () => {
    const mine = await properties(ORG_A, "a", 8), other = await properties(ORG_B, "b", 8);
    await tick(mine, ORG_A, PUSH); await tick(other, ORG_B, PUSH);
    await start(ORG_A, USER_A, mine, PUSH, false);
    await start(ORG_B, USER_B, other, PUSH, false);
    // Execuția agenției A a căzut după trei anunțuri: blocarea cozii a rămas, unul dintre anunțuri era în lucru.
    await admin.rpc("portal_bulk_claim_agencies", { _worker: WORKER_X, _limit: 1, _ttl_seconds: 120, _max_active: 4, _only: ORG_A });
    await pg.query(`UPDATE portal_bulk_items SET status = 'ok', attempts = 1, finished_at = now() WHERE property_id = ANY($1::uuid[])`, [mine.slice(0, 3)]);
    await pg.query(`UPDATE portal_bulk_items SET status = 'running', locked_until = now() - interval '1 second' WHERE property_id = $1`, [mine[3]]);

    const first = okApply();
    await runPortalBulkTick(admin as never, deps(first), { maxProperties: 100, budgetMs: 60_000 });
    expect(first).toHaveBeenCalledTimes(8);
    expect(await one(`SELECT status FROM portal_bulk_jobs WHERE organization_id = $1`, [ORG_B])).toEqual({ status: "done" });
    expect(await statuses(`job_id IN (SELECT id FROM portal_bulk_jobs WHERE organization_id = '${ORG_A}')`)).toEqual({ ok: 3, queued: 4, running: 1 });

    // Blocarea expiră singură; nimeni nu o eliberează de mână.
    await pg.query(`UPDATE portal_bulk_jobs SET lease_until = now() - interval '1 second' WHERE lease_worker = $1`, [WORKER_X]);
    const second = okApply();
    await runPortalBulkTick(admin as never, deps(second), { maxProperties: 100, budgetMs: 60_000 });
    expect(second).toHaveBeenCalledTimes(5);
    expect(await statuses()).toEqual({ ok: 16 });
    expect((await one<{ n: number }>(`SELECT count(*)::int AS n FROM portal_bulk_items WHERE attempts > 1`)).n).toBe(0);
  });
});

describe("PB3 — limita agențiilor lucrate simultan", () => {
  it("mai multe agenții decât limita: cel mult atâtea deodată, toate intră prin rotație și toate termină", async () => {
    const agencies = Array.from({ length: 7 }, (_, index) => ({ org: orgId(index + 1), user: userId(index + 1), letter: String(index + 1) }));
    for (const agency of agencies) {
      await activate(agency.org);
      const ids = await properties(agency.org, agency.letter, 12);
      await tick(ids, agency.org, PUSH);
      await start(agency.org, agency.user, ids, PUSH, false);
    }
    const orgs = await orgOf();
    const active = new Map<string, number>();
    const firstTurn: string[] = [];
    let peakAgencies = 0;
    const apply = vi.fn<BulkProcessDeps["apply"]>(async (input) => {
      const org = orgs.get(input.propertyId) as string;
      if (!firstTurn.includes(org)) firstTurn.push(org);
      active.set(org, (active.get(org) ?? 0) + 1);
      peakAgencies = Math.max(peakAgencies, [...active.values()].filter((count) => count > 0).length);
      await wait(6);
      active.set(org, (active.get(org) ?? 1) - 1);
      return input.selections.map((selection) => ({ portalId: selection.portalId, ok: true, message: "Retras." }));
    });
    // Felie scurtă: o agenție lucrează puțin, apoi lasă rândul.
    await runPortalBulkTick(admin as never, deps(apply), { maxProperties: 1_000, budgetMs: 120_000, agencies: 2, sliceMs: 15 });
    expect(peakAgencies).toBeLessThanOrEqual(2);
    expect(await statuses()).toEqual({ ok: 84 });
    expect((await all(`SELECT 1 FROM portal_bulk_jobs WHERE status <> 'done'`))).toEqual([]);
    // Rotație: fiecare agenție a primit primul rând înainte ca vreuna să-și termine toată coada de 12.
    const firstDone = apply.mock.calls.findIndex((_, index) => {
      const org = orgs.get(apply.mock.calls[index]![0].propertyId);
      return apply.mock.calls.slice(0, index + 1).filter(([input]) => orgs.get(input.propertyId) === org).length === 12;
    });
    const seenBefore = new Set(apply.mock.calls.slice(0, firstDone + 1).map(([input]) => orgs.get(input.propertyId)));
    expect(firstTurn).toHaveLength(7);
    expect(seenBefore.size).toBeGreaterThanOrEqual(5);
  });

  it("limita se ține pe tot serverul: o a doua pornire nu trece peste agențiile deja în lucru", async () => {
    for (const [index, org] of [ORG_A, ORG_B, orgId(3)].entries()) {
      await activate(org);
      await start(org, userId(index + 1), await properties(org, String(index + 1), 2), PUSH, false);
    }
    const claim = (worker: string, limit: number) => admin.rpc("portal_bulk_claim_agencies", { _worker: worker, _limit: limit, _ttl_seconds: 60, _max_active: 2 });
    expect(((await claim(WORKER_X, 5)).data as unknown[]).length).toBe(2);
    expect((await claim("ffffffff-ffff-4fff-8fff-ffffffffffff", 5)).data).toEqual([]);
    expect(BULK_PARALLEL_AGENCIES).toBe(4);
  });
});

describe("PB3 — limita comună a unui portal", () => {
  it("portal cu limită pentru tot Habitoo: cel mult două apeluri deodată, oricâte agenții au de lucru; cont de agenție: separat", async () => {
    const agencies = [ORG_A, ORG_B, orgId(3)];
    for (const [index, org] of agencies.entries()) {
      await activate(org);
      const ids = await properties(org, String(index + 1), 10);
      await tick(ids, org, SHARED); await tick(ids, org, PUSH);
      await start(org, userId(index + 1), ids, SHARED, false);
      await start(org, userId(index + 1), ids, PUSH, false);
    }
    const orgs = await orgOf();
    const running = new Map<string, number>();
    const peak = new Map<string, number>();
    const sharedOrder: string[] = [];
    const apply = vi.fn<BulkProcessDeps["apply"]>(async (input) => {
      const portal = input.selections[0]!.portalId;
      const own = `${orgs.get(input.propertyId)}|${portal}`;
      if (portal === SHARED) sharedOrder.push(orgs.get(input.propertyId) as string);
      for (const key of [portal, own]) { running.set(key, (running.get(key) ?? 0) + 1); peak.set(key, Math.max(peak.get(key) ?? 0, running.get(key) as number)); }
      await wait(8);
      for (const key of [portal, own]) running.set(key, (running.get(key) as number) - 1);
      return input.selections.map((selection) => ({ portalId: selection.portalId, ok: true, message: "Retras." }));
    });
    await runPortalBulkTick(admin as never, deps(apply), { maxProperties: 1_000, budgetMs: 120_000 });
    expect(await statuses()).toEqual({ ok: 60 });
    expect(peak.get(SHARED)).toBe(2);
    // Portalul cu cont de agenție: cel mult două apeluri pe agenție, dar mai mult de două pe tot Habitoo.
    for (const org of agencies) expect(peak.get(`${org}|${PUSH}`)).toBeLessThanOrEqual(2);
    expect(peak.get(PUSH)).toBeGreaterThan(2);
    // Împărțire egală: în primele 15 apeluri pe portalul comun, fiecare agenție a primit între 4 și 6.
    for (const org of agencies) {
      const share = sharedOrder.slice(0, 15).filter((entry) => entry === org).length;
      expect(share).toBeGreaterThanOrEqual(4);
      expect(share).toBeLessThanOrEqual(6);
    }
  });

  it("locul eliberat trece la agenția care a așteptat cel mai mult de la ultimul ei rând", async () => {
    const gate = createFairBulkGate();
    const order: string[] = [];
    let running = 0, top = 0;
    const call = (party: string) => gate("portal", 1, party, async () => { running += 1; top = Math.max(top, running); order.push(party); await wait(2); running -= 1; });
    // A cere șase locuri înaintea celorlalte; B și C câte două.
    await Promise.all([...Array.from({ length: 6 }, () => call("A")), call("B"), call("B"), call("C"), call("C")]);
    expect(top).toBe(1);
    expect(order.slice(0, 7)).toEqual(["A", "B", "C", "A", "B", "C", "A"]);
    expect(order).toHaveLength(10);
  });
});

describe("PB3 — progresul", () => {
  it("arată doar coada agenției proprii", async () => {
    const mine = await properties(ORG_A, "a", 3), other = await properties(ORG_B, "b", 5);
    await start(ORG_A, USER_A, mine, PUSH, false);
    // Același utilizator inventat apare și în altă agenție: coada aceleia nu se vede din agenția A.
    await start(ORG_B, USER_A, other, PUSH, false);
    const read = async (org: string) => buildBulkActivity((await admin.rpc("portal_bulk_activity", { _org: org, _user: USER_A, _since: "2000-01-01T00:00:00Z" })).data as never, (id) => id);
    expect((await read(ORG_A)).actions.map((action) => action.total)).toEqual([3]);
    expect((await read(ORG_B)).actions.map((action) => action.total)).toEqual([5]);
  });
});

describe("PB3 — coada publicărilor obișnuite", () => {
  const queue = async (org: string, letter: string, count: number, portal = "portal-x") => {
    for (let index = 0; index < count; index += 1) {
      await pg.query(`INSERT INTO portal_publish_jobs(organization_id, property_id, portal_key, requested_by, next_attempt_at) VALUES ($1, $2, $3, $4, now() - interval '1 hour' + make_interval(secs => $5))`,
        [org, `${letter}0000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, portal, USER_A, index]);
    }
  };
  const claimOne = async () => ((await admin.rpc("claim_portal_publish_jobs", { _limit: 1, _lease_seconds: 60 })).data as { id: string; organization_id: string; property_id: string; status: string }[])[0];
  const finish = (id: string) => pg.query(`UPDATE portal_publish_jobs SET status = 'done', locked_at = NULL, claim_token = NULL, finished_at = now() WHERE id = $1`, [id]);

  it("în același portal, o agenție cu multe joburi nu o ține pe loc pe alta: agențiile intră pe rând", async () => {
    const ORG_C = orgId(3);
    await queue(ORG_A, "a", 20);
    await queue(ORG_B, "b", 2);
    await queue(ORG_C, "c", 1);
    const order: string[] = [];
    for (let round = 0; round < 23; round += 1) {
      const job = await claimOne();
      if (!job) break;
      expect(job.status).toBe("running");
      order.push(job.organization_id);
      await finish(job.id);
    }
    expect(order).toHaveLength(23);
    expect(order.slice(0, 5)).toEqual([ORG_A, ORG_B, ORG_C, ORG_A, ORG_B]);
    expect(order.slice(5).every((org) => org === ORG_A)).toBe(true);
  });

  it("ordinea din coada unei agenții și limita de două joburi pe portal rămân cele vechi", async () => {
    await queue(ORG_A, "a", 4);
    const first = await claimOne(), second = await claimOne();
    expect([first?.property_id, second?.property_id]).toEqual(["a0000000-0000-4000-8000-000000000001", "a0000000-0000-4000-8000-000000000002"]);
    // Două joburi în lucru pe portal: al treilea așteaptă.
    expect(await claimOne()).toBeUndefined();
    await finish(first!.id);
    expect((await claimOne())?.property_id).toBe("a0000000-0000-4000-8000-000000000003");
  });
});
