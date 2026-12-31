// Ce spune aplicația când o cerere eșuează. Pur, fără rețea: primește eroarea și întoarce o propoziție în română.
// Regula: mesajul în română scris de server se arată; altfel un text scurt, potrivit situației. Textul tehnic
// („Request failed with status …”, „Internal error”, coduri, adrese) nu ajunge niciodată pe ecran.

import { AI_CONSENT_NEEDED } from "./ai-consent";

export type ProblemKind = "preview" | "offline" | "session" | "access" | "missing" | "conflict" | "invalid" | "busy" | "update" | "server" | "refused" | "unknown";

/** The status of an answer from the CRM; `null` when the error is not one. Structural, so it needs no client import. */
export function problemStatus(error: unknown): number | null {
  if (!error || typeof error !== "object") return null;
  const { name, status } = error as { name?: unknown; status?: unknown };
  return name === "ApiError" && typeof status === "number" ? status : null;
}

export function problemKind(error: unknown): ProblemKind {
  const name = error && typeof error === "object" ? (error as { name?: unknown }).name : null;
  if (name === "BackendUnavailableError") return "preview";
  if (name === "UpdateRequiredError") return "update";
  const status = problemStatus(error);
  if (status === null) {
    // No answer at all. A request that never reached the CRM fails as a TypeError on the phone and in the browser.
    return error instanceof TypeError || name === "AbortError" || name === "TimeoutError" ? "offline" : "unknown";
  }
  if (status === 401) return "session";
  if (status === 403) return "access";
  if (status === 404 || status === 410) return "missing";
  if (status === 409) return "conflict";
  if (status === 400 || status === 422) return "invalid";
  if (status === 429) return "busy";
  if (status === 426) return "update";
  if (status >= 500) return "server";
  return "refused";
}

export const PROBLEM_TEXTS: Record<Exclude<ProblemKind, "refused" | "unknown">, string> = {
  preview: "Datele agenției nu sunt disponibile în această previzualizare.",
  offline: "Fără internet. Verifică conexiunea și încearcă din nou.",
  session: "Sesiunea a expirat. Ieși din cont și intră din nou.",
  access: "Nu ai acces la această acțiune.",
  missing: "Nu am găsit ce căutai. Poate a fost șters între timp.",
  conflict: "Datele s-au schimbat între timp. Reîncarcă și încearcă din nou.",
  invalid: "Datele trimise nu sunt valide. Verifică-le și încearcă din nou.",
  busy: "Prea multe cereri. Așteaptă puțin și încearcă din nou.",
  update: "Actualizează aplicația ca să continui.",
  server: "Eroare la server. Încearcă din nou peste câteva momente.",
};
export const PROBLEM_FALLBACK = "Ceva nu a mers. Încearcă din nou.";

// What the route helper and the database layer answer in English: never shown.
const TECHNICAL = new Set(["internal error", "update required", "input is not valid json", "invalid input", "request body too large", "input must be a json object", "not found", "not allowed", "already exists", "sign-in required", "unauthorized", "forbidden", "bad request"]);
const TECHNICAL_MARKS = /request failed|status \d{3}|\bhttps?\b|[{}<>[\]=;]|\b[a-z]+_[a-z_]+\b|error:|exception|\bundefined\b|\bnull\b|\bat \w+[.(]|\bjwt\b|\bsql\b|\bjson\b/i;
const DIACRITICS = /[ăâîșțşţ]/i;
const ROMANIAN_WORDS = /(^|[^\p{L}])(nu|este|sunt|si|la|de|din|cu|pe|un|se|sa|mai|poate|fost|care|pentru|ai|are|incearca|alege)(?=$|[^\p{L}])/iu;

/** The text is a sentence written in Romanian for the agent, not a technical answer. */
export function isUserSentence(text: string): boolean {
  const clean = text.trim();
  if (clean.length < 3 || clean.length > 400) return false;
  if (TECHNICAL.has(clean.replace(/[.!]+$/, "").toLowerCase())) return false;
  if (TECHNICAL_MARKS.test(clean)) return false;
  return DIACRITICS.test(clean) || ROMANIAN_WORDS.test(clean);
}

/** The sentence the CRM wrote for this refusal (`{ error }` in the answer), when it is one in Romanian. */
export function serverSentence(error: unknown): string | null {
  if (problemStatus(error) === null) return null;
  const body = (error as { body?: unknown }).body;
  const text = body && typeof body === "object" && "error" in body ? (body as { error?: unknown }).error : null;
  return typeof text === "string" && isUserSentence(text) ? text.trim() : null;
}

/**
 * What the screen says: the CRM's own Romanian sentence, else the short text for the situation. `fallback` is the
 * screen's own sentence, used when the situation says nothing more precise than „it did not work”.
 */
export function problemText(error: unknown, fallback: string = PROBLEM_FALLBACK): string {
  // The agent chose „Nu acum” on the agreement for AI: nothing was sent, and the screen says where to agree.
  if (error && typeof error === "object" && (error as { name?: unknown }).name === "AiConsentNeededError") return AI_CONSENT_NEEDED;
  const sentence = serverSentence(error);
  if (sentence) return sentence;
  const kind = problemKind(error);
  return kind === "refused" || kind === "unknown" ? fallback : PROBLEM_TEXTS[kind];
}
