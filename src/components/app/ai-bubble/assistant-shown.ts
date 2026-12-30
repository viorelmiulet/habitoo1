/**
 * RB1 — dacă robotul din colț se arată. Răspunsul agenției („asistent pornit”) vine printr-o cerere separată,
 * care poate întârzia sau eșua; cât nu există un răspuns, se folosește ultimul răspuns primit de același
 * utilizator în acest browser. Un răspuns primit are mereu ultimul cuvânt, deci „oprit pe agenție” ascunde robotul.
 * Aici se hotărăște doar ce se vede: drepturile asistentului se verifică pe server la fiecare mesaj.
 */
const KEY = "habitoo.habi.on.";

export function assistantShown(input: { answered: boolean; enabled: boolean; remembered: boolean | null }): boolean {
  return input.answered ? input.enabled : input.remembered === true;
}

export function readAssistantSeen(owner: string | null | undefined): boolean | null {
  if (!owner || typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(KEY + owner);
    return value === "1" ? true : value === "0" ? false : null;
  } catch {
    return null;
  }
}

export function rememberAssistantSeen(owner: string | null | undefined, on: boolean) {
  if (!owner || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY + owner, on ? "1" : "0");
  } catch {
    // fără stocare în browser, robotul apare când sosește răspunsul
  }
}
