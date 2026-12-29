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

export const HANDOFF_WRONG_CODE = "Codul nu este corect. Verifică-l și scrie-l din nou.";
export const HANDOFF_LOCKED = "Prea multe încercări greșite. Apasă din nou „Continuă cu Google”.";
export const HANDOFF_EXPIRED = "Codul a expirat sau a fost deja folosit. Apasă din nou „Continuă cu Google”.";
export const HANDOFF_REFUSED = "Intrarea nu a putut fi terminată pe acest telefon. Apasă din nou „Continuă cu Google”.";
