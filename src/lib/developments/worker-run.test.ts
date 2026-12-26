import { describe, it, expect, vi } from "vitest";
import type { CloneJobDb, CloneJobDeps, CloneJobItem, CloneJobRow } from "./clone-jobs";
import { cloneAllocationLane, runDevelopmentWorker, WORKER_COPIES, WORKER_PORTAL_UNITS, type PortalLane } from "./worker-run";
import { allPortals } from "@/lib/portals/registry";

/** Coada de alocări în memorie, cu același contract ca baza: `step` întoarce elementul în curs până îl confirmă `advance`. */
function fakeQueue(total: number, isSkipped: (index: number) => boolean = () => false) {
  const state = { processed: 0, pending: null as CloneJobItem | null, clones: 0, finished: false, released: 0, claims: 0, fails: [] as string[], log: [] as string[] };
  const db: Omit<CloneJobDb, "claim"> & { claim: () => Promise<CloneJobRow | null> } = {
    claim: async () => { if (state.finished) return null; state.claims += 1; return { id: "j", organization_id: "org", development_id: "d", attempts: 1 }; },
    step: async () => {
      if (state.pending) return state.pending;
      if (state.processed >= total) return null;
      const i = state.processed;
      if (isSkipped(i)) state.pending = { index: i, copies: [], files: [], skipped: [{ original_id: `o${i}`, original_reference: `HB-${i}`, reason: "deja în ansamblu" }] };
      else { state.clones += 1; state.pending = { index: i, copies: [{ original_id: `o${i}`, original_reference: `HB-${i}`, copy_id: `c${i}`, copy_reference: `HB-9${i}` }], skipped: [], files: [{ from: `org/o${i}/a.jpg`, to: `org/c${i}/a.jpg`, copy_id: `c${i}` }] }; }
      return state.pending;
    },
    advance: async (_j, index) => { if (state.pending?.index === index) { state.processed = index + 1; state.pending = null; state.log.push("a"); } },
    release: async () => { state.released += 1; },
    finish: async () => { state.finished = true; },
    fail: async (_j, error) => { state.fails.push(error); return "retry"; },
  };
  return { db, state };
}
const deps = (over: Partial<CloneJobDeps> = {}): CloneJobDeps => ({
  copyFile: vi.fn(async () => true), removeImage: vi.fn(async () => {}),
  activatedPortals: async () => new Set(["storia"]), definitions: allPortals,
  developmentPortals: async () => [], applySelection: vi.fn(async () => []), ...over,
});
/** Operația de portaluri în memorie: `units` unități de făcut. */
function fakePortal(units: number, log: string[] = []) {
  const state = { done: 0, closed: 0 };
  const lane: PortalLane = {
    next: async () => { if (state.done >= units) return "empty"; state.done += 1; log.push("p"); return "unit"; },
    close: async () => { state.closed += 1; },
  };
  return { lane, state };
}
const noPortal = () => fakePortal(0).lane;

describe("AL2 — o rulare împarte timpul între portaluri și alocări", () => {
  it("cu ambele cozi pline, aceeași rulare avansează și portalurile, și alocarea, pe rând", async () => {
    const { db, state } = fakeQueue(30);
    const portal = fakePortal(20, state.log);
    const lane = cloneAllocationLane(db, deps());
    const r = await runDevelopmentWorker(portal.lane, lane);
    expect(r).toMatchObject({ portalUnits: WORKER_PORTAL_UNITS, copies: WORKER_COPIES, skipped: 0, timedOut: false });
    expect(state.log.slice(0, 10).join("")).toBe("papapapapa");
    expect(state.log.join("")).toBe("papapapapaaaaaa");
    expect(state.processed).toBe(10); expect(portal.state.done).toBe(5);
    // Comanda de alocare a fost revendicată o dată și eliberată o dată; banda de portal închisă o dată.
    expect(state.claims).toBe(1); expect(state.released).toBe(1); expect(portal.state.closed).toBe(1);
    expect(lane.stats).toEqual({ runs: 1, processed: 10 });
  });

  it("o coadă goală nu o oprește pe cealaltă", async () => {
    const empty = fakeQueue(0); empty.state.finished = true;
    const portal = fakePortal(3);
    expect(await runDevelopmentWorker(portal.lane, cloneAllocationLane(empty.db, deps()))).toMatchObject({ portalUnits: 3, copies: 0 });
    const { db, state } = fakeQueue(4);
    expect(await runDevelopmentWorker(noPortal(), cloneAllocationLane(db, deps()))).toMatchObject({ portalUnits: 0, copies: 4 });
    expect(state.finished).toBe(true);
  });

  it("60 de anunțuri sărite se termină într-o singură rulare, și cu portalurile ocupate", async () => {
    for (const portalUnits of [0, 20]) {
      const { db, state } = fakeQueue(60, () => true);
      const r = await runDevelopmentWorker(fakePortal(portalUnits).lane, cloneAllocationLane(db, deps()));
      expect(r).toMatchObject({ copies: 0, skipped: 60, portalUnits: Math.min(portalUnits, 5) });
      expect(state.finished).toBe(true); expect(state.clones).toBe(0);
    }
  });

  it("limita de 10 copii este respectată, iar anunțurile sărite nu o consumă", async () => {
    const all = fakeQueue(25);
    expect(await runDevelopmentWorker(noPortal(), cloneAllocationLane(all.db, deps()))).toMatchObject({ copies: 10, skipped: 0 });
    expect(all.state.clones).toBe(10); expect(all.state.finished).toBe(false); expect(all.state.released).toBe(1);
    // 30 sărite, apoi copii: cele sărite nu scad din cele 10 copii.
    const mixed = fakeQueue(50, (i) => i < 30);
    expect(await runDevelopmentWorker(noPortal(), cloneAllocationLane(mixed.db, deps()))).toMatchObject({ copies: 10, skipped: 30 });
    expect(mixed.state.processed).toBe(40);
  });

  it("cel mult 100 de anunțuri sărite pe rulare", async () => {
    const { db, state } = fakeQueue(150, () => true);
    expect(await runDevelopmentWorker(noPortal(), cloneAllocationLane(db, deps()))).toMatchObject({ skipped: 100 });
    expect(state.processed).toBe(100); expect(state.released).toBe(1);
  });

  it("bugetul de timp epuizat oprește rularea și eliberează comanda; pasul început se termină", async () => {
    let clock = 0;
    const { db, state } = fakeQueue(30);
    const portal = fakePortal(0);
    // Fiecare copie durează 6 secunde: pașii pornesc la 0, 6, 12 și 18 s; al patrulea se termină la 24 s.
    const r = await runDevelopmentWorker(portal.lane, cloneAllocationLane(db, deps({ copyFile: async () => { clock += 6000; return true; } })), { now: () => clock });
    expect(r).toMatchObject({ copies: 4, timedOut: true });
    expect(state.processed).toBe(4); expect(state.pending).toBeNull(); expect(state.finished).toBe(false);
    expect(state.released).toBe(1); expect(portal.state.closed).toBe(1);
  });

  it("fără timp nu se revendică nicio comandă", async () => {
    const { db, state } = fakeQueue(5);
    const portal = fakePortal(5);
    const r = await runDevelopmentWorker(portal.lane, cloneAllocationLane(db, deps()), { now: (() => { let t = 0; return () => (t += 30_000); })() });
    expect(r).toMatchObject({ portalUnits: 0, copies: 0, timedOut: true });
    expect(state.claims).toBe(0); expect(portal.state.done).toBe(0);
  });

  it("eroarea operației de portaluri nu oprește alocările", async () => {
    const { db, state } = fakeQueue(6);
    const errors: string[] = [];
    const close = vi.fn(async () => {});
    const r = await runDevelopmentWorker({ next: async () => { throw new Error("Housera indisponibil"); }, close }, cloneAllocationLane(db, deps()), { onError: (lane) => errors.push(lane) });
    expect(r).toMatchObject({ portalUnits: 0, copies: 6 });
    expect(state.finished).toBe(true); expect(errors).toEqual(["portal"]); expect(close).toHaveBeenCalledTimes(1);
  });

  it("eroarea alocării nu oprește operația de portaluri", async () => {
    // Coada de alocări nu poate fi citită deloc.
    const portalA = fakePortal(20); const errors: string[] = [];
    const broken = fakeQueue(5); broken.db.claim = async () => { throw new Error("conexiune întreruptă"); };
    expect(await runDevelopmentWorker(portalA.lane, cloneAllocationLane(broken.db, deps()), { onError: (lane) => errors.push(lane) })).toMatchObject({ portalUnits: 5, copies: 0 });
    expect(errors).toEqual(["allocation"]);
    // Un anunț eșuează: încercarea e raportată prin `fail`, comanda rămâne deschisă, portalurile continuă.
    const portalB = fakePortal(20);
    const { db, state } = fakeQueue(5);
    const advance = db.advance; db.advance = async (...a) => { if (state.processed === 2) throw new Error("canceling statement due to statement timeout"); return advance(...a); };
    const r = await runDevelopmentWorker(portalB.lane, cloneAllocationLane(db, deps()));
    expect(r).toMatchObject({ portalUnits: 5, copies: 2 });
    expect(state.fails).toEqual(["canceling statement due to statement timeout"]); expect(state.finished).toBe(false); expect(state.released).toBe(0);
  });

  it("reluarea după întrerupere nu creează copii duble", async () => {
    const { db, state } = fakeQueue(8);
    const advance = db.advance; let broken = true;
    db.advance = async (...a) => { if (broken && state.processed === 3) throw new Error("conexiune întreruptă"); return advance(...a); };
    // Prima rulare se oprește după ce a patra copie a fost creată, dar înainte să fie confirmată.
    expect(await runDevelopmentWorker(noPortal(), cloneAllocationLane(db, deps()))).toMatchObject({ copies: 3 });
    expect(state.clones).toBe(4); expect(state.pending?.index).toBe(3);
    broken = false;
    const d = deps();
    expect(await runDevelopmentWorker(fakePortal(2).lane, cloneAllocationLane(db, d))).toMatchObject({ copies: 5, portalUnits: 2 });
    expect(state.clones).toBe(8); expect(state.processed).toBe(8); expect(state.finished).toBe(true);
    // Pozele elementului reluat se copiază din nou (operație repetabilă), fără o a doua clonă.
    expect(d.copyFile).toHaveBeenCalledWith("org/o3/a.jpg", "org/c3/a.jpg");
  });

  it("operațiile pe unități rămân o unitate pe rulare, iar o comandă terminată lasă loc următoarei", async () => {
    const jobs = [{ id: "w", organization_id: "org", development_id: "d", attempts: 1, operation: "withdraw" }, { id: "c", organization_id: "org", development_id: "d", attempts: 1, operation: "clone" }];
    const { db } = fakeQueue(3);
    const run = vi.fn(async () => ({ processed: 1, finished: false }));
    const lane = cloneAllocationLane({ ...db, claim: async () => jobs.shift() ?? null }, deps(), { is: (j) => j.operation !== "clone", run });
    expect(await runDevelopmentWorker(noPortal(), lane)).toMatchObject({ copies: 0 });
    expect(run).toHaveBeenCalledTimes(1); expect(jobs).toHaveLength(1); expect(lane.stats).toEqual({ runs: 1, processed: 1 });
  });
});
