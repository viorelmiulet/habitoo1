/**
 * LV1 — „Lead-urile agenției”: alegerea adminului de a vedea și lead-urile agenților.
 * Ține doar cât sesiunea de autentificare: `sessionStorage`, cu cheie per utilizator,
 * ștearsă la deconectare. Nu se salvează în localStorage, în filtrele listei sau în bază.
 */
const PREFIX = "habitoo.leadsAgencyView.v1.";
const memory = new Map<string, boolean>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export const agencyLeadsViewKey = (userId: string) => `${PREFIX}${userId}`;

export function readAgencyLeadsView(userId: string | null | undefined): boolean {
  if (!userId) return false;
  const known = memory.get(userId);
  if (known !== undefined) return known;
  try {
    return sessionStorage.getItem(agencyLeadsViewKey(userId)) === "1";
  } catch {
    return false;
  }
}

export function writeAgencyLeadsView(userId: string, value: boolean): void {
  memory.set(userId, value);
  try {
    if (value) sessionStorage.setItem(agencyLeadsViewKey(userId), "1");
    else sessionStorage.removeItem(agencyLeadsViewKey(userId));
  } catch {
    /* Fără stocare în browser, alegerea rămâne doar cât pagina e deschisă. */
  }
  emit();
}

/** La deconectare: nicio alegere nu trece în sesiunea următoare, pentru niciun utilizator. */
export function clearAgencyLeadsView(): void {
  memory.clear();
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(PREFIX)) sessionStorage.removeItem(key);
    }
  } catch {
    /* Stocare indisponibilă. */
  }
  emit();
}

export function subscribeAgencyLeadsView(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
