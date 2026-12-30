/**
 * Intrarea cu Google din aplicația de telefon, prin pagina Habitoo: reguli fără mediu, comune paginii,
 * serverului și testelor. Sesiunea nu trece niciodată prin adresă: pagina o predă serverului, iar telefonul
 * care a pornit cererea o ridică o singură dată, cu secretul lui și cu un cod.
 */

/** Schema aplicației de telefon (expo/app.json); un test o compară cu fișierul. */
export const HANDOFF_APP_SCHEME = "p0ed0592c57ac4230b7c4f4a2bb5746c5";
/** Ruta din aplicație care primește codul. */
export const HANDOFF_APP_ROUTE = "google-return";
/** Pagina Habitoo deschisă de aplicație. */
export const HANDOFF_PAGE_PATH = "/intrare-aplicatie";
/** Unde predă pagina sesiunea. */
export const HANDOFF_DEPOSIT_PATH = "/api/mobile-google-handoff";

/** Pachetul Android al aplicației (expo/app.json); un test îl compară cu fișierul. */
export const HANDOFF_ANDROID_PACKAGE = "com.rork.habitoocrm";
/** Unde trimite pagina pașii pentru jurnal. */
export const HANDOFF_STEP_PATH = "/api/mobile-google-handoff-step";

/**
 * Cookie-ul paginii: ține cererea telefonului și starea până la întoarcerea de la Google. HttpOnly, Secure,
 * SameSite=Lax, numai pentru calea paginii, 10 minute. Nu poartă nimic din sesiune.
 */
export const HANDOFF_COOKIE = "habitoo_handoff";
export const HANDOFF_COOKIE_SECONDS = 600;
export const isHandoffState = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{32}$/.test(value);

/** `typed`: încercarea vine de la o versiune a aplicației care primește numai codul scris (GL4). */
export type HandoffCookie = { challenge: string; state: string | null; typed?: true };

export function handoffCookieValue(cookie: HandoffCookie): string {
  return `${cookie.typed ? "v1t" : "v1"}.${cookie.challenge}.${cookie.state ?? ""}`;
}

/** Semnul din adresa paginii pentru o astfel de încercare. Nu poartă nimic despre utilizator. */
export const HANDOFF_TYPED_PARAM = "t";

/**
 * GL4: versiunea 2.0 a aplicației rămâne pe ecranul „Se termină intrarea cu Google…” când linkul o găsește
 * deschisă, deși intrarea a reușit. Codul scris pe ecranul de intrare nu trece prin acel ecran. Pentru 2.0,
 * pagina arată numai codul; de la 2.0.1 în sus, linkul merge ca înainte. `appVersion` este antetul `App-Version`.
 */
export function handoffNeedsTypedCode(appVersion: string | null | undefined): boolean {
  const core = (appVersion ?? "").split(/[+-]/)[0] ?? "";
  if (!/^\d+(\.\d+){0,2}$/.test(core)) return false;
  const [major = 0, minor = 0, patch = 0] = core.split(".").map(Number);
  return major === 2 && minor === 0 && patch === 0;
}

/** Adresa paginii dată aplicației de `getMobileLinks`. */
export const handoffPagePathFor = (appVersion: string | null | undefined) =>
  handoffNeedsTypedCode(appVersion) ? `${HANDOFF_PAGE_PATH}?${HANDOFF_TYPED_PARAM}=1` : HANDOFF_PAGE_PATH;

/** Citește cookie-ul din antetul cererii; null când lipsește sau nu are forma lui. */
export function readHandoffCookie(header: string | null): HandoffCookie | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const at = part.indexOf("=");
    if (at < 0 || part.slice(0, at).trim() !== HANDOFF_COOKIE) continue;
    const [version, challenge, state, ...rest] = part.slice(at + 1).trim().split(".");
    if ((version !== "v1" && version !== "v1t") || rest.length > 0 || !isHandoffChallenge(challenge)) return null;
    if (state && !isHandoffState(state)) return null;
    return { challenge, state: state ? state : null, ...(version === "v1t" ? { typed: true as const } : {}) };
  }
  return null;
}

export function handoffSetCookie(cookie: HandoffCookie): string {
  return `${HANDOFF_COOKIE}=${handoffCookieValue(cookie)}; Path=${HANDOFF_PAGE_PATH}; Max-Age=${HANDOFF_COOKIE_SECONDS}; HttpOnly; Secure; SameSite=Lax`;
}

/** Pașii scriși în jurnal. Lista este fixă: orice altceva este aruncat. */
export const HANDOFF_SERVER_STEPS = ["page_loaded", "restart", "returned", "deposited", "picked_link", "picked_code", "refused"] as const;
/** Pașii pe care îi poate anunța pagina. */
export const HANDOFF_PAGE_STEPS = ["auto_tried", "still_visible", "button", "return_session", "return_error", "back_auto", "back_button", "code_only"] as const;
export type HandoffStep = (typeof HANDOFF_SERVER_STEPS)[number] | (typeof HANDOFF_PAGE_STEPS)[number];
export const isPageStep = (value: unknown): value is (typeof HANDOFF_PAGE_STEPS)[number] =>
  typeof value === "string" && (HANDOFF_PAGE_STEPS as readonly string[]).includes(value);

/** Codurile de eroare care pot ajunge în jurnal; restul devin „other”. */
export const HANDOFF_ERROR_CODES = [
  "access_denied",
  "server_error",
  "temporarily_unavailable",
  "invalid_request",
  "unauthorized_client",
  "unsupported_response_type",
  "invalid_scope",
  "interaction_required",
  "login_required",
  "account_selection_required",
  "consent_required",
  "state_mismatch",
  "no_request",
  "no_tokens",
  "deposit_failed",
  "other",
] as const;
export const HANDOFF_REFUSAL_REASONS = ["bad_request", "bad_session", "bad_secret", "bad_code", "missing", "locked", "wrong", "unreadable", "stale", "unavailable"] as const;
export type HandoffDetail = (typeof HANDOFF_ERROR_CODES)[number] | (typeof HANDOFF_REFUSAL_REASONS)[number];
export const handoffErrorCode = (value: unknown): (typeof HANDOFF_ERROR_CODES)[number] =>
  typeof value === "string" && (HANDOFF_ERROR_CODES as readonly string[]).includes(value) ? (value as (typeof HANDOFF_ERROR_CODES)[number]) : "other";

/** Identificatorul scurt al unei încercări: 8 caractere hexazecimale. */
export const isAttemptId = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}$/.test(value);
export const NO_ATTEMPT = "--------";

/** Rândul din jurnal: numai identificatorul încercării, pasul și, la erori, un cod din listă. */
export function handoffStepLine(attempt: string, step: HandoffStep, detail?: HandoffDetail): string {
  return `[google-handoff] t=${isAttemptId(attempt) ? attempt : NO_ATTEMPT} step=${step}${detail ? ` code=${detail}` : ""}`;
}

/** Cât stă sesiunea criptată pe server. */
export const HANDOFF_TTL_SECONDS = 120;
export const HANDOFF_MAX_ATTEMPTS = 5;

/** Fără 0, 1, I, L și O: se citesc ușor de pe un ecran. */
export const SHORT_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const SHORT_CODE_LENGTH = 8;

export const isHandoffChallenge = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
export const isHandoffSecret = isHandoffChallenge;
export const isLinkCode = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);

/** Codul scris de agent: litere mari, fără spații și liniuțe; null când nu are forma unui cod scurt. */
export function normalizeShortCode(value: string): string | null {
  const clean = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length !== SHORT_CODE_LENGTH) return null;
  for (const char of clean) if (!SHORT_CODE_ALPHABET.includes(char)) return null;
  return clean;
}

/** „ABCD-EFGH”, cum îl arată pagina. */
export const formatShortCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

/** Linkul butonului „Înapoi în aplicație”: codul de unică folosință și primele caractere ale amprentei cererii. Niciun token. */
export function handoffAppLink(linkCode: string, challenge: string): string {
  return `${HANDOFF_APP_SCHEME}://${HANDOFF_APP_ROUTE}?code=${encodeURIComponent(linkCode)}&r=${challenge.slice(0, 16)}`;
}

/**
 * Același link, în forma `intent://` a Androidului: browserul îl dă numai pachetului aplicației, iar aplicația
 * primește exact adresa de mai sus (schema, ruta, `code` și `r`), deci îl citește la fel.
 */
export function handoffIntentLink(linkCode: string, challenge: string): string {
  return `intent://${HANDOFF_APP_ROUTE}?code=${encodeURIComponent(linkCode)}&r=${challenge.slice(0, 16)}#Intent;scheme=${HANDOFF_APP_SCHEME};package=${HANDOFF_ANDROID_PACKAGE};end`;
}

export const HANDOFF_WRONG_CODE = "Codul nu este corect. Verifică-l și scrie-l din nou.";
export const HANDOFF_LOCKED = "Prea multe încercări greșite. Apasă din nou „Continuă cu Google”.";
export const HANDOFF_EXPIRED = "Codul a expirat sau a fost deja folosit. Apasă din nou „Continuă cu Google”.";
export const HANDOFF_REFUSED = "Intrarea nu a putut fi terminată pe acest telefon. Apasă din nou „Continuă cu Google”.";
