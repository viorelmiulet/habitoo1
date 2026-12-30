// Ieșirea de pe ecranul `google-return` (linkul „Înapoi în aplicație”), fără React Native, ca să ruleze sub
// `bun test`. Ecranul nu se mai întoarce „înapoi” după o intrare reușită: ecranul de intrare de sub el este
// scos din stivă chiar când sesiunea este lăsată să treacă, deci întoarcerea nu ar mai avea unde ajunge.

/** După răspuns, dacă ecranul este încă deschis, pleacă încă o dată singur. */
export const RETURN_FALLBACK_MS = 5000;
/** Fără răspuns de la server în acest timp, ecranul spune ce se întâmplă și arată butonul de întoarcere. */
export const RETURN_NO_ANSWER_MS = 20_000;

export const RETURN_WORKING = "Se termină intrarea cu Google…";
export const RETURN_SLOW = "Intrarea durează mai mult decât de obicei. Verifică internetul, apoi întoarce-te și încearcă din nou.";
export const RETURN_BACK = "Înapoi la intrare";

export type ReturnState = {
  /** Răspunsul încercării: `null` cât încă nu a venit. */
  entered: boolean | null;
  /** Există o sesiune pe telefon. */
  hasSession: boolean;
  /** Sesiunea este încă ținută pe loc, cât CRM-ul verifică agenția. */
  held: boolean;
  /** Există un ecran sub acesta. */
  canGoBack: boolean;
};

export type ReturnExit =
  /** Încă nu se pleacă nicăieri. */
  | { kind: "wait" }
  /** Acasă ia locul acestui ecran: nici el, nici ecranul de intrare nu rămân în istoric. */
  | { kind: "home" }
  /** Înapoi la ecranul de dedesubt. */
  | { kind: "back" }
  /** Ecranul de intrare ia locul acestuia (aplicația a fost pornită de link). */
  | { kind: "sign-in" };

/**
 * Unde pleacă ecranul. Cu sesiune lăsată să treacă, ecranele contului există în stivă și ecranul de intrare
 * nu mai există: după o intrare reușită, Acasă ia locul acestui ecran. Fără sesiune, stiva nu se schimbă,
 * deci întoarcerea la ecranul de intrare este sigură.
 */
export function returnExit(state: ReturnState): ReturnExit {
  if (state.entered === null || state.held) return { kind: "wait" };
  if (state.hasSession) {
    // Linkul a sosit când agentul era deja în cont (a doua oară): ecranul iese fără să schimbe nimic.
    if (!state.entered && state.canGoBack) return { kind: "back" };
    return { kind: "home" };
  }
  return state.canGoBack ? { kind: "back" } : { kind: "sign-in" };
}

/** Ce face butonul „Înapoi la intrare”, apăsat cât răspunsul încă lipsește. */
export function returnLeaveNow(state: Pick<ReturnState, "hasSession" | "held" | "canGoBack">): ReturnExit {
  const exit = returnExit({ ...state, held: false, entered: false });
  return exit.kind === "wait" ? { kind: "sign-in" } : exit;
}

/** Linkul sosit când agentul este deja în cont nu mai cere nimic serverului. */
export function returnSkipsRedeem(state: { hasSession: boolean; held: boolean; code: string | null }): boolean {
  return !state.code || (state.hasSession && !state.held);
}
