/** Corectura textelor site-ului (TX1) și corecturile rămase după ea (TX3). */
export const TX1_REVISION = "2026-12-29";
export const TX3_REVISION = "2026-12-30";
/** Sumele planurilor scrise ca la Abonament (TX4): prima pagină, Prețuri, întrebările frecvente și calculatorul de cost. */
export const TX4_REVISION = "2026-12-30";
/** Activarea fără aprobare (AP1): paginile portalurilor fixe trecute pe activare directă. */
export const AP1_REVISION = "2027-01-02";
/** Portalurile lipsă și textele de activare corectate (IN1): Vrexa.ro, vind.ro, descrierile proprii și cele cinci pagini corectate. */
export const IN1_REVISION = "2027-01-02";

/** Ultimele texte greșite de după IN1 (IN2): activarea la iMove, Publi24 + Romimo și PrimulAnunț; starea și linkul promise numai unde există. */
export const IN2_REVISION = "2027-01-02";

/** Editorial dates: change only when the corresponding page content changes. */
export const CONTENT_MODIFIED: Record<string, string> = {
  "/": TX4_REVISION, "/functionalitati": TX1_REVISION, "/functionalitati/aplicatie-mobil": TX1_REVISION,
  "/anunturi-proprietari": TX1_REVISION, "/analiza-comparativa-de-piata": TX1_REVISION,
  "/colaborare-intre-agentii": "2026-11-17", "/comisioane-agenti-imobiliari": "2026-11-17",
  "/import-proprietati": "2026-11-17", "/preturi": TX4_REVISION, "/despre": "2026-09-27",
  "/contact": "2026-11-17", "/integrari": IN1_REVISION, "/dezvoltatori": TX1_REVISION,
  "/extensie-chrome": "2026-11-17", "/aplicatie-mobila": TX1_REVISION, "/intrebari-frecvente": TX4_REVISION, "/dictionar-imobiliar": "2026-12-26",
  "/agentii": TX3_REVISION, "/comparatie": TX1_REVISION, "/comparatie/cost-crm-pe-agentie-vs-pe-agent": TX4_REVISION, "/alternative": TX1_REVISION, "/termeni": TX1_REVISION, "/politica-de-confidentialitate": "2026-11-08",
};

/**
 * Paginile de funcții și de integrări al căror text s-a schimbat la TX1 (comparate pagină cu pagină, înainte și
 * după) sau la TX3. Celelalte, inclusiv portalurile adăugate din SuperAdmin, își păstrează data comună.
 */
const TX1_FEATURE_SLUGS = ["proprietati", "contacte", "cereri", "lead-uri", "potriviri-automate", "activitati", "calendar", "obiective", "dashboard", "rapoarte", "contracte"];
const TX1_INTEGRATION_SLUGS = [
  "clickimob", "imobli", "imobiliaremilitari", "locuit", "bazaruldecase", "imobiliareplus", "properstar", "la-cheie", "imospot", "imo24", "homezz", "zonata",
  "homedirect", "vumsi", "ofera", "storia", "zup", "housera", "olx", "publi24-romimo", "imopedia", "primulanunt", "vdi",
];
/** IN1: pagina nouă Vrexa.ro, cele cinci pagini cu activarea corectată și cele patru portaluri din SuperAdmin cu descriere proprie. */
export const IN1_DYNAMIC_SLUGS = ["vind-ro", "cauta-ro", "propri-ro", "vand-ro"];
const IN1_INTEGRATION_SLUGS = ["vrexa", "imo24", "zonata", "imopedia", "imobiliare-ro", "homepitch", ...IN1_DYNAMIC_SLUGS];
const IN2_INTEGRATION_SLUGS = ["imove", "publi24-romimo", "primulanunt", "propri-ro", "vand-ro"];
export const SLUG_PAGE_MODIFIED: Record<string, string> = {
  ...Object.fromEntries(TX1_FEATURE_SLUGS.map((slug) => [`/functionalitati/${slug}`, TX1_REVISION])),
  ...Object.fromEntries(TX1_INTEGRATION_SLUGS.map((slug) => [`/integrari/${slug}`, TX1_REVISION])),
  "/integrari/imobiliare-ro": TX3_REVISION,
  "/integrari/vumsi": AP1_REVISION, "/integrari/homedirect": AP1_REVISION,
  ...Object.fromEntries(IN1_INTEGRATION_SLUGS.map((slug) => [`/integrari/${slug}`, IN1_REVISION])),
  ...Object.fromEntries(IN2_INTEGRATION_SLUGS.map((slug) => [`/integrari/${slug}`, IN2_REVISION])),
};

// These pages all receive new editorial summaries and related links in SEO1.
export function contentModified(path: string): string | undefined {
  return CONTENT_MODIFIED[path] ?? SLUG_PAGE_MODIFIED[path] ?? (/^\/(functionalitati|integrari)\/[^/]+$/.test(path) ? "2026-11-17" : undefined);
}