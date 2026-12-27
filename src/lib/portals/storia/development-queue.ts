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

/**
 * ST2: unitatea are un uuid, dar Storia a răspuns că anunțul cu exact acel uuid nu există
 * (crearea fusese refuzată). Doar atunci următoarea încercare creează din nou; orice altă
 * stare cu uuid rămâne editare, ca un anunț existent să nu fie dublat.
 */
export function storiaUnitMissingOnPortal(unit: {
  status: string;
  external_uuid: string | null;
  last_error: string | null;
}): boolean {
  if (unit.status !== "error" || !unit.external_uuid || !unit.last_error) return false;
  return /NotFoundException|not found/i.test(unit.last_error) && unit.last_error.includes(unit.external_uuid);
}

/** EX2: starea „expired” a unei investiții sau unități, afișată cu motivul de la EX1. */
export const STORIA_DEV_EXPIRED_LABEL = "Expirat pe Storia";

/**
 * Anunțul retras sau expirat există încă pe Storia: reluarea cerută de utilizator îl
 * reactivează (`/activate`) și apoi îl editează, fără să creeze altul.
 */
export function storiaDevNeedsActivation(entity: { status: string; external_uuid: string | null }): boolean {
  return Boolean(entity.external_uuid) && (entity.status === "withdrawn" || entity.status === "expired");
}
