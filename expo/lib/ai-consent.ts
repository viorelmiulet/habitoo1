// IP2 — the agreement for AI, on the phone. Pure: what counts as agreed, the row in Cont, and the error a function
// with AI raises when the agent chose „Nu acum”. Every word of the agreement itself is written by the CRM
// (`getMobileAiConsent`), so the names of the providers are always the ones used today.

/** What the CRM says about the agreement of the signed-in account. Structural, so tests need no generated client. */
export type AiConsentState = { required: boolean; accepted: boolean; version: string };

/** A function with AI may start: the account agreed to today's text, or the CRM does not ask this copy of the app. */
export function aiConsentAllows(state: AiConsentState | null | undefined): boolean {
  return Boolean(state && (state.accepted || !state.required));
}

export const AI_CONSENT_ROW = "Acord pentru AI";
export const AI_CONSENT_ROW_VALUE = { given: "Dat", missing: "Nedat" } as const;
export const AI_CONSENT_NEEDED = "Funcția folosește AI și pornește numai cu acordul tău. Îl dai din Cont, la „Acord pentru AI”.";
export const AI_CONSENT_LOAD_FAILED = "Textul acordului nu a putut fi încărcat.";
export const AI_CONSENT_SAVE_FAILED = "Alegerea nu a putut fi salvată. Încearcă din nou.";
export const AI_CONSENT_SAVED = "Acordul a fost salvat.";
export const AI_CONSENT_WITHDRAWN = "Acordul a fost retras. Funcțiile cu AI nu mai trimit nimic.";

/** Raised instead of the request when the agent did not agree: nothing was sent. */
export class AiConsentNeededError extends Error {
  constructor() {
    super(AI_CONSENT_NEEDED);
    this.name = "AiConsentNeededError";
  }
}

export function isAiConsentNeeded(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { name?: unknown }).name === "AiConsentNeededError");
}

export type AiConsentGateDeps = {
  /** What is known without asking the CRM again; `null` when nothing is. */
  known: () => AiConsentState | null;
  /** Reads the agreement from the CRM. A failure is thrown on: without an answer nothing is sent. */
  read: () => Promise<AiConsentState>;
  /** Shows the agreement and resolves with what the agent chose. */
  ask: () => Promise<boolean>;
};

/**
 * Stands in front of every function that sends data to an AI: passes when the account agreed, otherwise shows the
 * agreement once and passes only on „Accept”. On „Nu acum”, or when the agreement cannot be read, the request is not made.
 */
export async function passAiConsent(deps: AiConsentGateDeps): Promise<void> {
  const state = deps.known() ?? (await deps.read());
  if (aiConsentAllows(state)) return;
  if (!(await deps.ask())) throw new AiConsentNeededError();
}
