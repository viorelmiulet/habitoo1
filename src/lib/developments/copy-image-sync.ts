/**
 * SY3: copiile din ansambluri preiau pozele originalului. Baza de date notează cererea și aliniază rândurile;
 * lucrătorul de aici copiază fișierele noi în folderul copiei și șterge fișierele rămase fără poză.
 * O poză nouă intră în galeria copiei doar după ce fișierul ei a fost copiat.
 */
export const COPY_IMAGE_BUCKET = "property-media";
export const COPY_IMAGE_SYNC_BATCH = 5;

export type CopyImagePlan = { skip: true } | { skip: false; version: number; files: { from: string; to: string }[] };
export type CopyImageApplyResult = {
  status: "synced" | "skipped" | "locked";
  added?: number; removed?: number; updated?: number; pending?: number; finished?: boolean;
  published?: boolean; organization_id?: string | null; actor?: string | null;
};
export type CopyImageSyncPorts = {
  claim: (limit: number) => Promise<{ copy_id: string }[]>;
  plan: (copyId: string) => Promise<CopyImagePlan>;
  /** Copiază un fișier al originalului în folderul copiei; `true` și când fișierul există deja. */
  copyFile: (from: string, to: string) => Promise<boolean>;
  apply: (copyId: string, version: number, copied: string[], partial: boolean) => Promise<CopyImageApplyResult>;
  fail: (copyId: string, error: string) => Promise<void>;
  /** Aceeași actualizare pe portalurile active ca la ștergerea manuală a unor poze dintr-un anunț publicat. */
  enqueuePortalUpdates: (organizationId: string, copyId: string, actorId: string) => Promise<void>;
  claimRemovals: (limit: number) => Promise<string[]>;
  removeFiles: (paths: string[]) => Promise<void>;
  finishRemovals: (paths: string[], ok: boolean) => Promise<void>;
  now?: () => number;
};

const message = (e: unknown) => (e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : "eroare necunoscută");

/** O rulare a lucrătorului: câteva copii, în limita de timp, apoi ștergerea fișierelor rămase fără poză. */
export async function runCopyImageSync(ports: CopyImageSyncPorts, options: { budgetMs?: number; batch?: number; maxRounds?: number } = {}) {
  const now = ports.now ?? Date.now;
  const started = now();
  const budget = options.budgetMs ?? 15_000;
  const out = { copies: 0, added: 0, removed: 0, pending: 0, failed: 0, filesRemoved: 0 };
  for (let round = 0; round < (options.maxRounds ?? 4) && now() - started < budget; round++) {
    const jobs = await ports.claim(options.batch ?? COPY_IMAGE_SYNC_BATCH);
    if (!jobs.length) break;
    for (const job of jobs) {
      try {
        const plan = await ports.plan(job.copy_id);
        if (plan.skip) continue;
        const copied: string[] = [];
        let partial = false;
        for (const file of plan.files) {
          if (now() - started >= budget) { partial = true; break; }
          if (await ports.copyFile(file.from, file.to).catch(() => false)) copied.push(file.to);
        }
        const r = await ports.apply(job.copy_id, plan.version, copied, partial);
        if (r.status !== "synced") continue;
        out.copies += 1; out.added += r.added ?? 0; out.removed += r.removed ?? 0; out.pending += r.pending ?? 0;
        if ((r.removed ?? 0) > 0 && r.published && r.organization_id && r.actor) {
          // Portalurile nu pot opri alinierea galeriei; eșecul rămâne doar în jurnalul serverului.
          await ports.enqueuePortalUpdates(r.organization_id, job.copy_id, r.actor).catch((e) => console.error("[copy-image-sync] portal update", message(e)));
        }
      } catch (e) {
        out.failed += 1;
        await ports.fail(job.copy_id, message(e)).catch(() => {});
      }
    }
  }
  const paths = await ports.claimRemovals(100).catch(() => [] as string[]);
  if (paths.length) {
    let ok = true;
    try { await ports.removeFiles(paths); } catch { ok = false; }
    await ports.finishRemovals(paths, ok).catch(() => {});
    if (ok) out.filesRemoved = paths.length;
  }
  return out;
}
