/**
 * Foaia Manrope (Google Fonts) a aplicației CRM, a paginilor de autentificare și a paginilor
 * fără tema publică. Paginile de prezentare folosesc Inter, Space Grotesk și JetBrains Mono,
 * servite de pe site, deci nu o primesc în HTML.
 */
export const APP_FONT_HREF = "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap";

/** Platforma (CRM și SuperAdmin) folosește Manrope servit din proiect (`src/styles.css`), nu foaia Google. */
export function usesProjectFont(pathname: string): boolean {
  return /^\/(app|superadmin|abonament)(\/|$)/.test(pathname);
}

/** Rădăcinile paginilor de prezentare al căror conținut nu folosește Manrope (măsurat în browser). */
const FONT_FREE_ROOTS = new Set([
  "", "functionalitati", "integrari", "dezvoltatori", "agentii", "blog", "intrebari-frecvente", "dictionar-imobiliar", "anunturi-proprietari",
  "analiza-comparativa-de-piata", "colaborare-intre-agentii", "comisioane-agenti-imobiliari", "import-proprietati", "extensie-chrome",
  "aplicatie-mobila", "termeni", "politica-de-confidentialitate", "despre", "contact", "comparatie", "alternative", "oferta",
  "acces-cont", "stergere-date",
]);

/**
 * Adevărat pentru orice pagină care are nevoie de Manrope din primul moment: /app, /superadmin,
 * autentificare, /preturi (nota „+ TVA”), /semnare, /o/..., dezabonare și orice cale necunoscută (404).
 */
export function needsAppFont(pathname: string): boolean {
  return !FONT_FREE_ROOTS.has(pathname.split("/")[1] ?? "");
}
