/**
 * Reîncercare la blocaj reciproc în baza de date (Postgres 40P01). Pur și sigur
 * în browser: operația primește până la trei reîncercări, cu o pauză scurtă și
 * aleatorie; abia apoi utilizatorul vede un mesaj, în română.
 */

export const DEADLOCK_BUSY_MESSAGE = "Anunțul se actualizează deja pe portaluri. Încearcă din nou peste câteva secunde.";
export const DEADLOCK_MAX_RETRIES = 3;

export function isDeadlockError(error: unknown): boolean {
  if (!error || typeof error !== "object") return typeof error === "string" && /deadlock detected/i.test(error);
  const e = error as { code?: unknown; message?: unknown };
  return e.code === "40P01" || (typeof e.message === "string" && /deadlock detected/i.test(e.message));
}

export type DeadlockRetryOptions = {
  retries?: number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
};

/** Pauza dinaintea reîncercării `attempt` (1, 2, 3): 80–330 ms, crescătoare. */
export function deadlockRetryDelayMs(attempt: number, random: () => number): number {
  return Math.round((80 + random() * 250) * attempt);
}

/**
 * Rulează `run`; o eroare 40P01, aruncată sau întoarsă în câmpul `error`
 * (forma răspunsurilor bazei de date), repornește operația. După ultima
 * încercare aruncă `DEADLOCK_BUSY_MESSAGE`. Alte erori trec neschimbate.
 */
export async function withDeadlockRetry<T>(run: () => PromiseLike<T> | T, options: DeadlockRetryOptions = {}): Promise<T> {
  const retries = options.retries ?? DEADLOCK_MAX_RETRIES;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const random = options.random ?? Math.random;
  for (let attempt = 0; ; attempt += 1) {
    let deadlocked = false;
    try {
      const result = await run();
      const returned = result && typeof result === "object" ? (result as { error?: unknown }).error : null;
      if (!isDeadlockError(returned)) return result;
      deadlocked = true;
    } catch (e) {
      if (!isDeadlockError(e)) throw e;
      deadlocked = true;
    }
    if (deadlocked && attempt >= retries) throw new Error(DEADLOCK_BUSY_MESSAGE);
    await sleep(deadlockRetryDelayMs(attempt + 1, random));
  }
}
