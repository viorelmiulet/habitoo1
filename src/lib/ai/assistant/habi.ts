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
  // HP2: publicările programate și numărătoarea pe portal
  "list_portal_schedules",
  "count_portal_listings",
  // HP3: portalurile activate ale agenției
  "list_agency_portals",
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
  // HP1: publicare, retragere, programare și anularea programării pe portaluri
  "portal_publish",
  "portal_withdraw",
  "portal_schedule",
  "portal_schedule_cancel",
] as const;

/** Câți pași (apeluri la model) are o întrebare: caută, citește detaliul, compară, răspunde. */
export const HABI_MAX_STEPS = 8;
/** Câte instrumente poate executa o întrebare. */
export const HABI_MAX_TOOL_CALLS = 16;
/** Bugetul de timp al unei întrebări: după el nu mai pornește niciun pas. */
export const HABI_DEADLINE_MS = 75_000;
/** Lungimea răspunsului, cu tot cu gândire: destul pentru o întrebare cu mai mulți pași. */
export const HABI_MAX_OUTPUT_TOKENS = 8192;
/**
 * Nivelul de gândire pentru pasul final al întrebărilor care compară, analizează un preț, combină mai multe surse sau
 * propun o acțiune. Modelul standard (Gemini 3.5 Flash) acceptă `minimal`, `low`, `medium` și `high`.
 */
export const HABI_THINKING_LEVEL = "medium" as const;
/** Nivelul redus: alegerea instrumentului și întrebările obișnuite (o căutare, o listă, o fișă). */
export const HABI_THINKING_LIGHT = "low" as const;

/** Instrumentele ale căror rezultate cer o analiză: preț și comparabile, potriviri, scoruri, verificări. */
export const HABI_ANALYSIS_TOOLS: readonly string[] = [
  "get_acp", "get_acp_history", "get_acp_report", "get_comparables", "match_client_to_properties", "get_agency_insight", "score_prospect", "validate_marketing_facts",
];

/** Din ce parte a agenției citește fiecare instrument; două părți diferite într-o întrebare = surse combinate. */
const HABI_TOOL_SOURCE: Record<string, string> = {
  find_properties: "anunturi", get_property_details: "anunturi", find_developments: "anunturi", get_property_portals: "portaluri",
  list_portal_schedules: "portaluri", count_portal_listings: "portaluri", list_agency_portals: "portaluri",
  search_crm_leads: "leaduri", get_crm_lead: "leaduri", get_crm_priorities: "leaduri", search_crm_contacts: "contacte", get_crm_contact: "contacte",
  search_crm_requests: "cereri", match_client_to_properties: "potriviri", list_activities: "activitati", get_crm_activity_history: "activitati",
  get_today_actions: "activitati", find_contracts: "contracte", get_report: "rapoarte", get_agency_insight: "rapoarte",
  get_acp: "acp", get_acp_history: "acp", get_acp_report: "acp", get_comparables: "acp",
  get_property_marketing_context: "marketing", get_property_media_context: "marketing", get_existing_listing_text: "marketing",
  get_agency_branding_context: "marketing", validate_marketing_facts: "marketing",
  search_prospects: "oportunitati", get_prospect: "oportunitati", get_prospect_duplicates: "oportunitati", score_prospect: "oportunitati",
  list_prospecting_sources: "oportunitati", get_prospecting_run: "oportunitati", get_help: "ghiduri",
};

/** Ce spune Habi că face cât rulează un instrument (HR2): texte scrise de noi, fără nume tehnice, date sau argumente. */
const HABI_SOURCE_STATUS: Record<string, string> = {
  anunturi: "Mă uit la anunțuri…", portaluri: "Verific portalurile…", leaduri: "Mă uit la lead-uri…", contacte: "Caut în contacte…",
  cereri: "Mă uit la cereri…", potriviri: "Caut potriviri…", activitati: "Verific activitățile…", contracte: "Mă uit la contracte…",
  rapoarte: "Citesc rapoartele…", acp: "Verific analiza de preț…", marketing: "Mă uit la textele anunțului…",
  oportunitati: "Mă uit la oportunități…", ghiduri: "Caut în ghiduri…",
};
export const HABI_STATUS_ACTION = "Pregătesc propunerea…";
export const HABI_STATUS_OTHER = "Caut în datele agenției…";
/** Starea afișată pentru instrumentul care rulează. Un nume necunoscut primește textul general, niciodată numele lui. */
export function habiToolStatus(tool: string): string {
  if ((HABI_ACTION_TOOLS as readonly string[]).includes(tool)) return HABI_STATUS_ACTION;
  return HABI_SOURCE_STATUS[HABI_TOOL_SOURCE[tool] ?? ""] ?? HABI_STATUS_OTHER;
}

/** Cât se așteaptă răspunsul unei întrebări identice, trimise cât prima este încă în lucru (două file, legătură căzută). */
export const HABI_IN_FLIGHT_WAIT_MS = 20_000;
export const HABI_IN_FLIGHT_POLL_MS = 1_500;

export type HabiThinkingLevel = typeof HABI_THINKING_LEVEL | typeof HABI_THINKING_LIGHT;

/**
 * Cât gândește modelul la apelul următor (HR1). Regula se uită numai la instrumentele chemate până acum și la
 * rezultatul lor, niciodată la cuvintele din mesaj: fără niciun rezultat (alegerea instrumentului) și după o singură
 * citire obișnuită, nivel redus; nivel mediu când întrebarea a propus o acțiune, a folosit un instrument de analiză,
 * a citit din două părți diferite ale agenției sau a deschis două elemente de același fel (o comparație).
 */
export function habiThinkingLevel(calls: readonly { name: string; ok: boolean; arguments?: string; data?: unknown }[]): HabiThinkingLevel {
  const done = calls.filter((call) => call.ok);
  if (done.length === 0) return HABI_THINKING_LIGHT;
  if (done.some((call) => (HABI_ACTION_TOOLS as readonly string[]).includes(call.name))) return HABI_THINKING_LEVEL;
  if (done.some((call) => HABI_ANALYSIS_TOOLS.includes(call.name))) return HABI_THINKING_LEVEL;
  // O listă oprită la limita ei poate fi incompletă: modelul cântărește dacă mai are de căutat.
  if (done.some((call) => resultMayBeIncomplete(call.data, call.arguments))) return HABI_THINKING_LEVEL;
  const sources = new Set(done.map((call) => HABI_TOOL_SOURCE[call.name] ?? call.name));
  if (sources.size >= 2) return HABI_THINKING_LEVEL;
  const detail = new Map<string, Set<string>>();
  for (const call of done) {
    if (!/^get_/.test(call.name)) continue;
    const seen = detail.get(call.name) ?? new Set<string>();
    seen.add(call.arguments ?? "");
    detail.set(call.name, seen);
  }
  return [...detail.values()].some((seen) => seen.size >= 2) ? HABI_THINKING_LEVEL : HABI_THINKING_LIGHT;
}

/** Câte rânduri întoarce o căutare când nu i se cere altă limită. */
const DEFAULT_LIST_LIMIT = 10;

/** Rezultatul este o listă care a atins limita cerută, sau spune singur că are mai multe decât arată. */
export function resultMayBeIncomplete(data: unknown, args?: string): boolean {
  if (data === null || typeof data !== "object") return false;
  const record = data as Record<string, unknown>;
  if (typeof record["total"] === "number" && typeof record["shown"] === "number") return record["total"] > record["shown"];
  const list = Array.isArray(data) ? data : Object.values(record).find((value) => Array.isArray(value));
  if (!Array.isArray(list)) return false;
  let limit = DEFAULT_LIST_LIMIT;
  try {
    const asked = (JSON.parse(args ?? "{}") as { limit?: unknown }).limit;
    if (typeof asked === "number" && asked > 0) limit = asked;
  } catch { /* argumente necitibile: rămâne limita obișnuită */ }
  return list.length >= limit;
}

/** Câte citiri cerute în același răspuns al modelului rulează deodată. */
export const HABI_PARALLEL_READS = 4;

/**
 * Butoanele de sugestii cu răspuns previzibil (HR1): datele se citesc direct, cu instrumentul butonului și cu
 * drepturile utilizatorului, iar modelul este chemat o singură dată, pentru formulare. Butonul alege calea, nu textul.
 */
export const HABI_PRESETS = {
  no_followup: { tool: "get_crm_priorities", arguments: { focus: "without_followup" } },
  priorities: { tool: "get_crm_priorities", arguments: { focus: "priority", assignedToMe: true } },
} as const satisfies Record<string, { tool: string; arguments: Record<string, unknown> }>;
export type HabiPresetKey = keyof typeof HABI_PRESETS;
export const HABI_PRESET_KEYS = Object.keys(HABI_PRESETS) as [HabiPresetKey, ...HabiPresetKey[]];

/** Mesajul afișat în conversație pentru o întrebare al cărei răspuns nu a mai ajuns (cererea a fost întreruptă). */
export const HABI_INTERRUPTED_MESSAGE = "Nu am apucat să răspund la această întrebare: cererea s-a întrerupt. Trimite-o din nou.";
/** După cât timp fără răspuns o întrebare salvată este socotită întreruptă: peste bugetul de timp al unei întrebări. */
export const HABI_INTERRUPTED_AFTER_MS = HABI_DEADLINE_MS + 45_000;

/**
 * Datele unui instrument, fără câmpurile goale: `null` și textul gol nu spun nimic modelului și ocupă loc în cerere.
 * Listele, zero și `false` rămân, pentru că „niciun rezultat” și „nu” sunt răspunsuri.
 */
export function withoutEmptyFields<T>(data: T): T {
  if (Array.isArray(data)) return data.map((item) => withoutEmptyFields(item)) as T;
  if (data !== null && typeof data === "object") {
    return Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== null && value !== undefined && value !== "").map(([key, value]) => [key, withoutEmptyFields(value)]),
    ) as T;
  }
  return data;
}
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
