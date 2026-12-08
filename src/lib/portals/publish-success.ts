/** A finished portal job earns the success tick on its portal card: it succeeded and left the listing online. */
export function publishJobCelebrates(job: { ok?: boolean | null; action?: string | null }): boolean {
  return job.ok === true && job.action !== "withdrawn";
}
