/**
 * Habi – un singur asistent (HA2): regulile pure. Ce instrumente are, cât are voie să lucreze la o întrebare și
 * verificarea că răspunsul nu pretinde o acțiune care nu s-a executat.
 */

/** Citirile lui Habi. Cele vechi, înlocuite de variante cu drepturile utilizatorului, nu mai sunt aici. */
export const HABI_READ_TOOLS = [
  // anunțuri, ansambluri, portaluri
  "find_properties",
  "get_property_details",
  "get_property_portals",
  "find_developments",
  // lead-uri, contacte, cereri, potriviri
  "search_crm_leads",
  "get_crm_lead",
  "search_crm_contacts",
  "get_crm_contact",
  "search_crm_requests",
  "match_client_to_properties",
  "get_crm_priorities",
  // activități și vizionări
  "list_activities",
  "get_crm_activity_history",
  "get_today_actions",
  // contracte, rapoarte, agenție
  "find_contracts",
  "get_report",
  "get_agency_insight",
  // ACP
  "get_acp",
  "get_acp_history",
  "get_acp_report",
  "get_comparables",
  // texte de marketing: doar citiri
  "get_property_marketing_context",
  "get_property_media_context",
  "get_existing_listing_text",
  "get_agency_branding_context",
  "validate_marketing_facts",
  // oportunități
  "search_prospects",
  "get_prospect",
  "get_prospect_duplicates",
  "score_prospect",
  "list_prospecting_sources",
  "get_prospecting_run",
  // folosirea Habitoo
  "get_help",
] as const;

/** Acțiunile pe care Habi le poate PROPUNE. Niciuna nu se execută fără „Aprobă”. */
export const HABI_ACTION_TOOLS = [
  "create_task",
  "create_note",
  "update_lead_status",
  "draft_client_message",
  "assign_lead",
  "create_property_match",
  "create_client_property_match",
  "generate_property_description",
  "generate_offer_draft",
] as const;

/** Câți pași (apeluri la model) are o întrebare: caută, citește detaliul, compară, răspunde. */
export const HABI_MAX_STEPS = 8;
/** Câte instrumente poate executa o întrebare. */
export const HABI_MAX_TOOL_CALLS = 16;
/** Bugetul de timp al unei întrebări: după el nu mai pornește niciun pas. */
export const HABI_DEADLINE_MS = 75_000;
/** Lungimea răspunsului, cu tot cu gândire: destul pentru o întrebare cu mai mulți pași. */
export const HABI_MAX_OUTPUT_TOKENS = 8192;
/** Nivelul de gândire al modelului standard pentru conversație. */
export const HABI_THINKING_LEVEL = "medium" as const;
/** De câte ori se continuă un răspuns tăiat la limita de lungime. */
export const HABI_MAX_CONTINUATIONS = 2;

export const HABI_PENDING_WARNING = "Nimic nu a fost executat încă: acțiunea propusă așteaptă aprobarea ta.";
export const HABI_NOT_EXECUTED_WARNING = "Habi nu a executat nicio acțiune în acest răspuns.";
export const HABI_PROPOSAL_FAILED_WARNING = "Propunerea nu a putut fi pregătită pentru aprobare. Nicio dată nu a fost modificată.";

const DONE = "(?:creat|adaugat|programat|mutat|schimbat|notat|salvat|trimis|setat|actualizat|inregistrat|alocat|marcat)";
/** „Am creat…”, „Ți-am programat…”: Habi spune la persoana întâi că a făcut ceva. */
const FIRST_PERSON_CLAIM = new RegExp(`\\bam\\s+(?:deja\\s+)?${DONE}\\b`);
/** „A fost creată…”: poate fi și un fapt din date, deci contează doar când o propunere tocmai așteaptă aprobarea. */
const PASSIVE_CLAIM = new RegExp(`\\b(?:a|au)\\s+fost\\s+(?:deja\\s+)?${DONE}[ae]?\\b`);

function fold(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/**
 * Habi nu execută nimic într-un răspuns. Dacă textul modelului spune totuși că a făcut ceva, utilizatorul primește
 * mențiunea adevărată: fie că acțiunea așteaptă aprobarea, fie că nu s-a executat nimic.
 */
export function actionClaimWarning(answer: string, hasPendingProposal: boolean): string | null {
  const text = fold(answer);
  if (hasPendingProposal) return FIRST_PERSON_CLAIM.test(text) || PASSIVE_CLAIM.test(text) ? HABI_PENDING_WARNING : null;
  return FIRST_PERSON_CLAIM.test(text) ? HABI_NOT_EXECUTED_WARNING : null;
}

const ISO_MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/;
const ROMANIA_PARTS = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Bucharest", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "longOffset",
});

/** Un moment exact, scris pe ora României: „2026-12-30T11:00+02:00”. Alt text rămâne neschimbat. */
export function romaniaMoment(value: string): string {
  if (!ISO_MOMENT.test(value)) return value;
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return value;
  const parts = Object.fromEntries(ROMANIA_PARTS.formatToParts(at).map((part) => [part.type, part.value]));
  const offset = (parts["timeZoneName"] ?? "").replace("GMT", "") || "+00:00";
  return `${parts["year"]}-${parts["month"]}-${parts["day"]}T${parts["hour"]}:${parts["minute"]}${offset}`;
}

/**
 * Datele unui instrument, cu toate momentele pe ora României. Baza de date le ține în UTC, iar modelul citește ora
 * așa cum o vede: fără conversie, o vizionare de la 11:00 ar fi spusă „la 09:00”.
 */
export function withRomaniaTimes<T>(data: T): T {
  if (typeof data === "string") return romaniaMoment(data) as T;
  if (Array.isArray(data)) return data.map((item) => withRomaniaTimes(item)) as T;
  if (data !== null && typeof data === "object") return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, withRomaniaTimes(value)])) as T;
  return data;
}
