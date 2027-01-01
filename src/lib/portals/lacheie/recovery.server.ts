/** PF1: reluarea este cerută cel mult o dată la atâtea secunde, oricâte rulări ar avea lucrătorul de publicare. */
export const LACHEIE_RECOVERY_EVERY_SECONDS = 300;

type RecoveryAdmin = {
  rpc: (
    name: "lacheie_image_limit_recovery_due" | "requeue_lacheie_image_limit_jobs",
    args: { _every_seconds: number } | { _defer: boolean },
  ) => PromiseLike<{ data: unknown; error: unknown }>;
};

/**
 * Releases only image-limit retries; never calls a portal itself. The database decides whether the five minutes have
 * passed (`lacheie_image_limit_recovery_due`), so parallel workers share one clock; when it is not due, nothing runs.
 */
export async function recoverLaCheieImageLimitJobs(admin: RecoveryAdmin): Promise<number> {
  const due = await admin.rpc("lacheie_image_limit_recovery_due", { _every_seconds: LACHEIE_RECOVERY_EVERY_SECONDS });
  if (due.error) throw new Error("La Cheie: reluarea anunțurilor blocate de limita pozelor a eșuat.");
  if (due.data !== true) return 0;
  const { data, error } = await admin.rpc("requeue_lacheie_image_limit_jobs", { _defer: false });
  if (error) throw new Error("La Cheie: reluarea anunțurilor blocate de limita pozelor a eșuat.");
  return typeof data === "number" ? data : 0;
}
