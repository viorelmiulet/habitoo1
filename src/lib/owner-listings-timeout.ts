export const OWNER_LISTINGS_TIMEOUT_MS = 15_000;

/** Covers the complete client call, including authentication and transport. */
export async function withOwnerListingsTimeout<T>(work: PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(work),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Încărcarea a depășit 15 secunde. Reîncearcă sau șterge filtrele.")), OWNER_LISTINGS_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}