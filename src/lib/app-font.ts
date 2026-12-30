/**
 * Foaia Manrope (Google Fonts) a paginilor de autentificare și a paginilor fără tema publică.
 * Site-ul public (SP1) și platforma (WB1) folosesc Manrope servit din proiect, deci nu o primesc.
 */
export const APP_FONT_HREF = "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap";

/** Platforma (CRM și SuperAdmin) folosește Manrope servit din proiect (`src/styles.css`), nu foaia Google. */
export function usesProjectFont(pathname: string): boolean {
  return /^\/(app|superadmin|abonament)(\/|$)/.test(pathname);
}

/** Rădăcinile site-ului public: Manrope vine din proiect, fără foaia Google. */
const FONT_FREE_ROOTS = new Set([
  "", "functionalitati", "integrari", "dezvoltatori", "agentii", "blog", "intrebari-frecvente", "dictionar-imobiliar", "anunturi-proprietari",
  "analiza-comparativa-de-piata", "colaborare-intre-agentii", "comisioane-agenti-imobiliari", "import-proprietati", "extensie-chrome",
  "aplicatie-mobila", "termeni", "politica-de-confidentialitate", "despre", "contact", "comparatie", "alternative", "oferta",
  "acces-cont", "stergere-date", "preturi",
]);

/**
 * Adevărat pentru orice pagină care are nevoie de Manrope din primul moment: /app, /superadmin,
 * autentificare, /semnare, /o/..., dezabonare și orice cale necunoscută (404).
 */
export function needsAppFont(pathname: string): boolean {
  return !FONT_FREE_ROOTS.has(pathname.split("/")[1] ?? "");
}
