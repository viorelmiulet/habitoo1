import { type CloneCopy, type ClonePortalSkip, type CloneSkip } from "./clone";
import type { PortalDefinition } from "@/lib/portals/registry";

export const CLONE_JOB_BATCH = 10;
export const CLONE_STARTED_TEXT = "Alocarea a pornit în fundal. Te anunțăm când se termină.";

export type CloneJobItem = { index: number; copies: CloneCopy[]; skipped: CloneSkip[]; files: { from: string; to: string; copy_id: string }[] };
export type CloneJobRow = { id: string; organization_id: string; development_id: string; attempts: number };
export type CloneJobDb = {
  claim: () => Promise<CloneJobRow | null>;
  step: (jobId: string) => Promise<CloneJobItem | null>;
  advance: (jobId: string, index: number, portalSkipped: ClonePortalSkip[], photoErrors: number) => Promise<void>;
  release: (jobId: string) => Promise<void>;
  /** Closes the job: `null` = done. A failed attempt goes through `fail`, never through here. */
  finish: (jobId: string, error: string | null) => Promise<void>;
  /** Records a failed attempt. The DB keeps the job open ("retry") or, after several attempts in a row without progress, closes it ("error"). */
  fail: (jobId: string, error: string) => Promise<"retry" | "error" | "closed">;
};
export type CloneJobDeps = {
  copyFile: (from: string, to: string) => Promise<boolean>;
  removeImage: (copyId: string, path: string) => Promise<void>;
  activatedPortals: (orgId: string) => Promise<Set<string>>;
  definitions: () => PortalDefinition[];
  developmentPortals: (developmentId:string,orgId:string) => Promise<string[]>;
  applySelection: (orgId: string, propertyId: string, portals: string[]) => Promise<{ portalId: string; ok: boolean; message: string | null }[]>;
};

export const CLONE_JOB_SKIP_LIMIT = 100;
export type CloneJobStep = "copy" | "skip" | "finished" | "retry" | "closed";
export type CloneJobSession = {
  job: CloneJobRow;
  /**
   * One property: "copy" when a copy was created, "skip" when it was skipped, "finished" when the job had nothing left
   * and was closed, "retry"/"closed" after a failed attempt (reported with `fail`; the DB decides which).
   */
  step: () => Promise<CloneJobStep>;
  /** Gives the lease back so a later run continues. No-op once the job finished or failed. */
  release: () => Promise<"released" | "retry" | "closed">;
};

/**
 * Holds one claimed job and processes it one property at a time. Each property is cloned in the DB (recorded as the
 * job's pending item), then photos are copied and portals preselected (both idempotent), then the item is committed.
 * An interrupted run resumes from the pending item without cloning it twice. An error never closes the job here: it
 * is reported with `fail`, and the DB alone decides between a later retry and closing after repeated attempts
 * without progress (same rule for runs that die without reporting).
 */
export async function openCloneJob(db: CloneJobDb, deps: CloneJobDeps, claimed?: CloneJobRow): Promise<CloneJobSession | null> {
  const job = claimed ?? await db.claim();
  if (!job) return null;
  let portals: string[] | null = null;
  let open = true;
  const fail = async (e: unknown): Promise<"retry" | "closed"> => {
    open = false;
    const msg = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : "eroare necunoscută";
    // If even the report fails, the lease expires and the next claim counts the attempt.
    const outcome = await db.fail(job.id, msg).catch(() => "retry" as const);
    return outcome === "retry" ? "retry" : "closed";
  };
  return {
    job,
    step: async () => {
      try {
        const item = await db.step(job.id);
        if (!item) { await db.finish(job.id, null); open = false; return "finished"; }
        let photoErrors = 0;
        for (const f of item.files) {
          const ok = await deps.copyFile(f.from, f.to).catch(() => false);
          if (!ok) { photoErrors += 1; await deps.removeImage(f.copy_id, f.to); }
        }
        const portalSkipped: ClonePortalSkip[] = [];
        if (item.copies.length) {
          portals ??= await deps.developmentPortals(job.development_id,job.organization_id);
          for (const c of item.copies) {
            if (!portals.length) break;
            try {
              for (const r of await deps.applySelection(job.organization_id, c.copy_id, portals)) if (!r.ok) portalSkipped.push({ copy_id: c.copy_id, portal: r.portalId, reason: r.message ?? "Portal nebifat." });
            } catch (e) {
              portalSkipped.push({ copy_id: c.copy_id, portal: "*", reason: e instanceof Error ? e.message : "Portalurile nu au putut fi bifate." });
            }
          }
        }
        await db.advance(job.id, item.index, portalSkipped, photoErrors);
        return item.copies.length ? "copy" : "skip";
      } catch (e) {
        return fail(e);
      }
    },
    release: async () => {
      if (!open) return "released";
      open = false;
      try { await db.release(job.id); return "released"; } catch (e) { return fail(e); }
    },
  };
}

/**
 * One job, one run: up to `batch` copies created and up to `skipLimit` properties skipped (skipped ones do not use
 * up the copy limit), then the lease is released for the next run.
 */
export async function runCloneJobOnce(db: CloneJobDb, deps: CloneJobDeps, batch = CLONE_JOB_BATCH, skipLimit = CLONE_JOB_SKIP_LIMIT): Promise<{ jobId: string | null; processed: number; finished: boolean }> {
  const session = await openCloneJob(db, deps);
  if (!session) return { jobId: null, processed: 0, finished: false };
  const jobId = session.job.id;
  let copies = 0, skipped = 0;
  while (copies < batch && skipped < skipLimit) {
    const r = await session.step();
    if (r === "copy") copies += 1;
    else if (r === "skip") skipped += 1;
    else return { jobId, processed: copies + skipped, finished: r !== "retry" };
  }
  const released = await session.release();
  return { jobId, processed: copies + skipped, finished: released === "closed" };
}
