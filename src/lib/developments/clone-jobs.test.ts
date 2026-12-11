import { describe, it, expect, vi } from "vitest";
import { runCloneJobOnce, type CloneJobDb, type CloneJobItem } from "./clone-jobs";
import { allPortals } from "@/lib/portals/registry";

/** In-memory job store mirroring the DB contract: step returns the pending item until advance commits it. */
function fakeDb(total: number) {
  const state = { processed: 0, pending: null as CloneJobItem | null, clones: 0, finished: null as null | { error: string | null }, released: 0, attempts: 0, lastError: null as string | null };
  const db: CloneJobDb = {
    claim: async () => { if (state.finished) return null; state.attempts += 1; return { id: "j", organization_id: "org", development_id: "d", attempts: state.attempts }; },
    step: async () => {
      if (state.pending) return state.pending;
      if (state.processed >= total) return null;
      state.clones += 1; const i = state.processed;
      state.pending = { index: i, copies: [{ original_id: `o${i}`, original_reference: `HB-${i}`, copy_id: `c${i}`, copy_reference: `HB-9${i}` }], skipped: [], files: [{ from: `org/o${i}/a.jpg`, to: `org/c${i}/a.jpg`, copy_id: `c${i}` }] };
      return state.pending;
    },
    advance: async (_j, index) => { if (state.pending?.index === index) { state.processed = index + 1; state.pending = null; state.attempts = 0; state.lastError = null; } },
    release: async () => { state.released += 1; },
    finish: async (_j, error) => { state.finished = { error }; },
    // Same rule as development_clone_job_fail: open until 5 attempts in a row made no progress.
    fail: async (_j, error) => {
      if (state.finished) return "closed";
      state.lastError = error;
      if (state.attempts < 5) return "retry";
      state.finished = { error: `s-a oprit la proprietatea HB-${state.processed} (poziția ${state.processed + 1} din ${total}): ${error}` };
      return "error";
    },
  };
  return { db, state };
}
const deps = (over: Partial<Parameters<typeof runCloneJobOnce>[1]> = {}) => ({
  copyFile: vi.fn(async () => true), removeImage: vi.fn(async () => {}),
  activatedPortals: async () => new Set(["storia"]), definitions: allPortals,
  developmentPortals:async()=>['storia'],
  applySelection: vi.fn(async (_o: string, _p: string, ids: string[]) => ids.map((portalId) => ({ portalId, ok: true, message: null }))), ...over,
});

describe("worker-ul alocării în fundal", () => {
  it('copiile noi primesc numai portalurile bifate la ansamblu',async()=>{const {db}=fakeDb(1);const d=deps({developmentPortals:async()=>['clickimob']});await runCloneJobOnce(db,d);expect(d.applySelection).toHaveBeenCalledWith('org','c0',['clickimob']);});
  it("procesează în loturi de 10 și termină la ultimul lot", async () => {
    const { db, state } = fakeDb(25); const d = deps();
    expect(await runCloneJobOnce(db, d)).toMatchObject({ processed: 10, finished: false });
    expect(state.processed).toBe(10); expect(state.released).toBe(1); expect(state.finished).toBeNull();
    await runCloneJobOnce(db, d);
    expect(await runCloneJobOnce(db, d)).toMatchObject({ processed: 5, finished: true });
    expect(state.processed).toBe(25); expect(state.clones).toBe(25); expect(state.finished).toEqual({ error: null });
    expect(d.applySelection).toHaveBeenCalledWith("org", "c0", ["storia"]);
  });

  it("reia după întrerupere de la elementul în curs, fără clonare dublă", async () => {
    const { db, state } = fakeDb(3);
    let calls = 0;
    const crash = deps({ applySelection: vi.fn(async () => { calls += 1; if (calls === 2) throw Object.assign(new Error("worker oprit"), { fatal: true }); return [{ portalId: "storia", ok: true, message: null }]; }) });
    // Simulate a hard stop: advance never happens for item 1 and the run dies before finishing.
    const dying = { ...db, advance: async (j: string, i: number, p: Parameters<CloneJobDb["advance"]>[2], e: number) => { if (i === 1) throw new Error("oprire"); return db.advance(j, i, p, e); }, finish: async () => {} };
    await runCloneJobOnce(dying, crash);
    expect(state.processed).toBe(1); expect(state.pending?.index).toBe(1); expect(state.clones).toBe(2);
    await runCloneJobOnce(db, deps());
    expect(state.processed).toBe(3); expect(state.clones).toBe(3); expect(state.finished).toEqual({ error: null });
  });

  it("o eroare trecătoare lasă lotul deschis, iar rularea următoare clonează proprietatea o singură dată", async () => {
    const { db, state } = fakeDb(3);
    let fails = 1;
    const flaky: CloneJobDb = { ...db, step: async (j) => { if (state.processed === 1 && !state.pending && fails-- > 0) throw new Error("canceling statement due to statement timeout"); return db.step(j); } };
    expect(await runCloneJobOnce(flaky, deps())).toMatchObject({ processed: 1, finished: false });
    expect(state.finished).toBeNull(); expect(state.lastError).toBe("canceling statement due to statement timeout"); expect(state.clones).toBe(1);
    expect(await runCloneJobOnce(flaky, deps())).toMatchObject({ processed: 2, finished: true });
    expect(state.clones).toBe(3); expect(state.processed).toBe(3); expect(state.finished).toEqual({ error: null });
  });

  it("se închide cu eroare abia după mai multe încercări la rând fără progres, cu proprietatea și motivul", async () => {
    const { db, state } = fakeDb(3);
    const broken: CloneJobDb = { ...db, step: async (j) => { if (state.processed === 1) throw { message: "deadlock detected" }; return db.step(j); } };
    const runs = [];
    // Prima rulare avansează cu o proprietate, deci nu se numără; urmează cinci rulări fără progres.
    for (let i = 0; i < 6; i++) runs.push((await runCloneJobOnce(broken, deps())).finished);
    expect(runs).toEqual([false, false, false, false, false, true]);
    expect(state.processed).toBe(1); expect(state.clones).toBe(1);
    expect(state.finished?.error).toContain("HB-1"); expect(state.finished?.error).toContain("deadlock detected");
  });

  it("dacă nici raportarea erorii nu reușește, lotul rămâne deschis", async () => {
    const { db, state } = fakeDb(1);
    const r = await runCloneJobOnce({ ...db, step: async () => { throw new Error("fetch failed"); }, fail: async () => { throw new Error("fetch failed"); } }, deps());
    expect(r.finished).toBe(false); expect(state.finished).toBeNull();
  });
});
