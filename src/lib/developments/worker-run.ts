/**
 * AL2 — o rulare a workerului ansamblurilor împarte bugetul de timp între operațiile de portal și alocări.
 * Logică pură: cozile reale sunt date ca „benzi” (`PortalLane`, `AllocationLane`), ca să poată fi testată fără bază.
 */
import { openCloneJob, type CloneJobDb, type CloneJobDeps, type CloneJobRow, type CloneJobSession } from "./clone-jobs";

export const WORKER_BUDGET_MS = 20_000;
export const WORKER_PORTAL_UNITS = 5;
export const WORKER_COPIES = 10;
export const WORKER_SKIPPED = 100;
/** Câte anunțuri sărite la rând face alocarea într-o tură, cât timp mai sunt și unități de portal de făcut. */
export const WORKER_SKIP_TURN = 10;
/** Operații pe unități (retragere, republicare, scoatere) terminate într-o rulare; neschimbat față de limita veche. */
export const WORKER_OTHER_JOBS = 5;

/** "unit" = o unitate de portal prelucrată; "empty" = nimic de făcut. */
export type PortalLane = { next: () => Promise<"unit" | "empty">; close: () => Promise<void> };
/** "copy"/"skip" = un anunț de alocat; "other" = o operație pe unități încheiată; "stop" = banda se oprește până la rularea următoare. */
export type AllocationStep = "copy" | "skip" | "other" | "empty" | "stop";
export type AllocationLane = { next: () => Promise<AllocationStep>; close: () => Promise<void> };
export type WorkerRunResult = { portalUnits: number; copies: number; skipped: number; timedOut: boolean };

/**
 * Alternează: o unitate de portal, apoi o tură de alocare (o copie sau până la `WORKER_SKIP_TURN` sărite). Când o
 * bandă e goală, oprită sau la limită, continuă cealaltă. Timpul se verifică înainte de fiecare pas; un pas început
 * se termină. O eroare a unei benzi o închide doar pe ea. La final ambele benzi își eliberează comanda.
 */
export async function runDevelopmentWorker(portal: PortalLane, allocation: AllocationLane, opts: { now?: () => number; budgetMs?: number; onError?: (lane: "portal" | "allocation", error: unknown) => void } = {}): Promise<WorkerRunResult> {
  const now = opts.now ?? Date.now, started = now(), budget = opts.budgetMs ?? WORKER_BUDGET_MS;
  const hasTime = () => now() - started < budget;
  const out: WorkerRunResult = { portalUnits: 0, copies: 0, skipped: 0, timedOut: false };
  let portalOpen = true, allocationOpen = true, others = 0;
  try {
    while (portalOpen || allocationOpen) {
      if (portalOpen) {
        if (out.portalUnits >= WORKER_PORTAL_UNITS) portalOpen = false;
        else if (!hasTime()) { out.timedOut = true; break; }
        else {
          try { if ((await portal.next()) === "unit") out.portalUnits += 1; else portalOpen = false; }
          catch (e) { portalOpen = false; opts.onError?.("portal", e); }
        }
      }
      let turnSkipped = 0;
      while (allocationOpen) {
        if (out.copies >= WORKER_COPIES || out.skipped >= WORKER_SKIPPED || others >= WORKER_OTHER_JOBS) { allocationOpen = false; break; }
        if (!hasTime()) { out.timedOut = true; break; }
        let step: AllocationStep;
        try { step = await allocation.next(); } catch (e) { allocationOpen = false; opts.onError?.("allocation", e); break; }
        if (step === "empty" || step === "stop") { allocationOpen = false; break; }
        if (step === "copy") out.copies += 1; else if (step === "skip") { out.skipped += 1; turnSkipped += 1; } else others += 1;
        // Cât mai sunt unități de portal, alocarea cedează rândul după o copie sau după câteva sărite.
        if (portalOpen && (step !== "skip" || turnSkipped >= WORKER_SKIP_TURN)) break;
      }
      if (out.timedOut) break;
    }
  } finally {
    await portal.close().catch((e) => opts.onError?.("portal", e));
    await allocation.close().catch((e) => opts.onError?.("allocation", e));
  }
  return out;
}

/**
 * Banda alocărilor peste coada reală: ține comanda de alocare revendicată cât lucrează la ea, trece la următoarea
 * când se termină și se oprește după o încercare eșuată lăsată deschisă. Comenzile care nu sunt alocări (operații pe
 * unități) merg prin `other`, o unitate pe rulare, ca înainte.
 */
export function cloneAllocationLane<J extends CloneJobRow>(
  db: Omit<CloneJobDb, "claim"> & { claim: () => Promise<J | null> },
  deps: CloneJobDeps,
  other?: { is: (job: J) => boolean; run: (job: J) => Promise<{ processed: number; finished: boolean }> },
): AllocationLane & { stats: { runs: number; processed: number } } {
  const stats = { runs: 0, processed: 0 };
  let session: CloneJobSession | null = null;
  return {
    stats,
    next: async () => {
      // Limită de siguranță: comenzi goale închise la rând într-un singur pas.
      for (let guard = 0; guard < 25; guard++) {
        if (!session) {
          const job = await db.claim();
          if (!job) return "empty";
          stats.runs += 1;
          if (other?.is(job)) {
            const r = await other.run(job);
            stats.processed += r.processed;
            return r.finished ? "other" : "stop";
          }
          session = await openCloneJob(db, deps, job);
          if (!session) return "empty";
        }
        const r = await session.step();
        if (r === "copy" || r === "skip") { stats.processed += 1; return r; }
        session = null;
        if (r === "retry") return "stop";
      }
      return "stop";
    },
    close: async () => { const s = session; session = null; if (s) await s.release(); },
  };
}
