// Un refuz spus de CRM în română: aceeași eroare simplă pe care o arată site-ul (mesajul neschimbat), plus codul cu care
// operațiile de telefon o trimit mai departe. Erorile care nu trec pe aici (furnizori, bază de date) nu ajung text la agent.
const said = new WeakMap<Error, number>();

/** Eroarea obișnuită a site-ului, ținută minte ca propoziție sigură de arătat. */
export function saidRefusal(message: string, status = 409): Error {
  const error = new Error(message);
  said.set(error, status);
  return error;
}

/** Codul unui refuz spus de CRM; `null` pentru orice altă eroare. */
export function saidStatus(problem: unknown): number | null {
  return problem instanceof Error ? (said.get(problem) ?? null) : null;
}
