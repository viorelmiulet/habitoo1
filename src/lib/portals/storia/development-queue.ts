/** SD1: reguli pure pentru operațiile Storia de ansamblu care așteaptă confirmarea operației anterioare. */
export const STORIA_DEV_REQUEUE_MS = 10 * 60_000;
export const STORIA_DEV_STALE_SENDING_MS = 24 * 3_600_000;
export const STORIA_DEV_UNCONFIRMED_MS = 48 * 3_600_000;
export const STORIA_DEV_MAX_JOBS = 10;
export const STORIA_DEV_BUDGET_MS = 40_000;
export const STORIA_DEV_UNCONFIRMED = "Storia nu a confirmat operația anterioară în 48 de ore; reia publicarea.";

export type StoriaDevWaitEntity = {
  status: string;
  external_uuid: string | null;
  updated_at: string | null;
  last_event_at: string | null;
};
export type StoriaDevWaitDecision =
  | { action: "proceed" }
  /** `sending` cu uuid de peste 24 h: anunțul există pe Storia, deci trece în `pending` și se trimite PUT. */
  | { action: "resume" }
  | { action: "requeue"; notBefore: string; requeuedAt: string }
  | { action: "expire" };

const ms = (value: string | null | undefined): number => {
  const parsed = value ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : 0;
};

export function storiaDevWaitDecision(
  entity: StoriaDevWaitEntity,
  job: { requeued_at: string | null },
  now: number,
): StoriaDevWaitDecision {
  if (entity.status !== "pending" && entity.status !== "sending") return { action: "proceed" };
  const lastChange = Math.max(ms(entity.updated_at), ms(entity.last_event_at));
  if (entity.status === "sending" && entity.external_uuid && now - lastChange > STORIA_DEV_STALE_SENDING_MS)
    return { action: "resume" };
  const first = ms(job.requeued_at);
  // O schimbare de stare după prima repunere repornește numărătoarea de 48 h.
  const sameWait = first > 0 && lastChange <= first;
  if (sameWait && now - first > STORIA_DEV_UNCONFIRMED_MS) return { action: "expire" };
  return {
    action: "requeue",
    notBefore: new Date(now + STORIA_DEV_REQUEUE_MS).toISOString(),
    requeuedAt: sameWait ? new Date(first).toISOString() : new Date(now).toISOString(),
  };
}
