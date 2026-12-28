// Furnizorul AI al traducerii, încărcat doar când un contract are a doua limbă. Fără importuri statice de server:
// poate fi folosit și din `*.functions.ts`.
/** BI4: furnizorul AI și tabelul de traduceri se încarcă doar când un contract are a doua limbă. */
export function lazyTranslationDeps(userId: string) {
  const real = import("@/lib/contracts/translation.server").then((module) => module.realTranslationDeps({ userId }));
  return {
    ai: async (request) => (await real).ai(request),
    hash: async (text) => (await real).hash(text),
    cacheGet: async (key) => (await real).cacheGet(key),
    cachePut: async (key, segments) => (await real).cachePut(key, segments),
  } satisfies import("@/lib/contracts/translation").TranslationDeps;
}

/** Mesajul traducerii refuzate ajunge la agent ca text simplu (fără valori din contract). */
export async function translated<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Error && error.name === "ContractTranslationError") throw new Error(error.message);
    throw error;
  }
}
