/**
 * Asistentul de lead-uri (browser-safe): schema răspunsului AI, filtrarea la
 * valorile spuse explicit de client, diferențele față de o cerere existentă și
 * verificarea ciornei (fără cifre inventate). Nu scrie nimic în baza de date.
 */
import { z } from "zod";

export const LEAD_INTENTS = ["viewing", "question", "negotiation", "other"] as const;
export type LeadIntent = (typeof LEAD_INTENTS)[number];
export const LEAD_INTENT_LABELS: Record<LeadIntent, string> = {
  viewing: "vrea vizionare",
  question: "are o întrebare",
  negotiation: "vrea să negocieze",
  other: "altceva",
};

const num = z.number().finite().nonnegative().nullable().optional();
const bool = z.boolean().nullable().optional();
export const leadAiResponseSchema = z.object({
  request: z.object({
    kind: z.enum(["buy", "rent"]).nullable().optional(),
    budget_min: num,
    budget_max: num,
    currency: z.enum(["EUR", "RON", "USD"]).nullable().optional(),
    cities: z.array(z.string().max(80)).max(10).nullable().optional(),
    areas: z.array(z.string().max(80)).max(20).nullable().optional(),
    rooms_min: num,
    rooms_max: num,
    surface_min: num,
    property_type: z.string().max(40).nullable().optional(),
    wants_parking: bool,
    wants_balcony: bool,
    furnished: bool,
    pets_allowed: bool,
    term: z.string().max(120).nullable().optional(),
  }),
  intent: z.enum(LEAD_INTENTS),
  language: z.string().max(10).nullable().optional(),
  draft: z.string().max(1500).nullable().optional(),
});
export type LeadAiResponse = z.infer<typeof leadAiResponseSchema>;

export type ExtractedRequest = {
  kind: "buy" | "rent" | null;
  budget_min: number | null;
  budget_max: number | null;
  currency: "EUR" | "RON" | "USD" | null;
  cities: string[];
  areas: string[];
  rooms_min: number | null;
  rooms_max: number | null;
  surface_min: number | null;
  property_type: string | null;
  wants_parking: boolean | null;
  wants_balcony: boolean | null;
  furnished: boolean | null;
  pets_allowed: boolean | null;
  term: string | null;
};

export const PROPERTY_TYPES = ["apartment", "studio", "house", "land", "commercial", "office"] as const;

export function fold(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Toate numerele din text, cu multiplicatori „k”/„mii”/„mil”. */
export function numbersIn(text: string): number[] {
  const out: number[] = [];
  const re = /(\d+(?:[.,\s]\d{3})*(?:[.,]\d+)?)\s*(k\b|mii\b|mil\b|milioane\b)?/gi;
  for (const m of fold(text).matchAll(re)) {
    let raw = m[1]!.replace(/\s/g, "");
    if (/[.,]\d{3}(?!\d)/.test(raw)) raw = raw.replace(/[.,](?=\d{3}(?!\d))/g, "");
    const n = Number(raw.replace(",", "."));
    if (!Number.isFinite(n)) continue;
    const mult = m[2]?.toLowerCase();
    out.push(n);
    if (mult === "k" || mult === "mii") out.push(n * 1000);
    if (mult === "mil" || mult === "milioane") out.push(n * 1_000_000);
  }
  return out;
}

const ROOM_WORDS: Record<string, number> = { o: 1, una: 1, un: 1, doua: 2, doi: 2, trei: 3, patru: 4, cinci: 5, sase: 6 };
function roomsIn(text: string): number[] {
  const t = fold(text);
  const out = new Set<number>();
  for (const m of t.matchAll(/(\d+|o|una|un|doua|doi|trei|patru|cinci|sase)\s*(?:-\s*)?(camere|camera|cam\b)/g)) {
    out.add(ROOM_WORDS[m[1]!] ?? Number(m[1]));
  }
  if (/garsonier/.test(t)) out.add(1);
  return [...out];
}

const mentioned = (n: number | null | undefined, list: number[]) =>
  typeof n === "number" && list.some((v) => Math.abs(v - n) < 0.5) ? n : null;

function words(text: string, values: string[] | null | undefined): string[] {
  const t = fold(text);
  return [...new Set((values ?? []).map((v) => v.trim()).filter((v) => v.length > 1 && t.includes(fold(v))))];
}

/** Păstrează doar valorile spuse explicit în mesajul clientului. */
export function sanitizeExtraction(raw: LeadAiResponse["request"], message: string): ExtractedRequest {
  const nums = numbersIn(message);
  const rooms = roomsIn(message);
  const t = fold(message);
  const hasCurrency = /€|eur|euro|lei|ron|\$|usd|dolari/.test(t);
  const budgetContext = /buget|pret|pana (?:in|la)|maximum|maxim|minim|eur|euro|€|lei|ron|usd|dolari/.test(t);
  const budgetMin = budgetContext ? mentioned(raw.budget_min, nums) : null;
  const budgetMax = budgetContext ? mentioned(raw.budget_max, nums) : null;
  const kindOk = raw.kind === "rent" ? /inchiri|chirie|rent/.test(t) : raw.kind === "buy" ? /cumpar|achizit|vanzare|buy/.test(t) : false;
  return {
    kind: kindOk ? raw.kind ?? null : null,
    budget_min: budgetMin,
    budget_max: budgetMax,
    currency: hasCurrency && (raw.currency === "EUR" ? /€|eur|euro/.test(t) : raw.currency === "RON" ? /lei|ron/.test(t) : raw.currency === "USD" ? /\$|usd|dolari/.test(t) : false) ? raw.currency ?? null : null,
    cities: words(message, raw.cities),
    areas: words(message, raw.areas),
    rooms_min: mentioned(raw.rooms_min, rooms),
    rooms_max: mentioned(raw.rooms_max, rooms),
    surface_min: /mp|m2|metri|m²/.test(t) ? mentioned(raw.surface_min, nums) : null,
    property_type: raw.property_type && ({ apartment: /apartament|\b\d+\s*camere/, studio: /garsonier/, house: /casa|case|vila/, land: /teren/, commercial: /comercial/, office: /birou/ } as Record<string, RegExp>)[raw.property_type]?.test(t) ? raw.property_type : null,
    wants_parking: raw.wants_parking && /parcar|garaj|loc de parcare/.test(t) && !/fara\s+(?:loc de\s+)?parcar|nu.*parcar/.test(t) ? true : null,
    wants_balcony: raw.wants_balcony && /balcon|terasa/.test(t) && !/fara\s+balcon|nu.*balcon/.test(t) ? true : null,
    furnished: typeof raw.furnished === "boolean" && /mobil/.test(t) && raw.furnished === !/nemobil|fara mobilier|nu.*mobilat/.test(t) ? raw.furnished : null,
    pets_allowed: raw.pets_allowed && /animal|caine|pisica|catel/.test(t) ? true : null,
    term: raw.term && raw.term.trim() && t.includes(fold(raw.term.trim())) ? raw.term.trim() : null,
  };
}

export function hasExtraction(e: ExtractedRequest): boolean {
  return Object.entries(e).some(([, v]) => (Array.isArray(v) ? v.length > 0 : v !== null));
}

export type RequestLike = Partial<Record<keyof ExtractedRequest, unknown>>;
export type ProposedChange = { field: keyof ExtractedRequest; value: unknown; text: string; evidence?: string };

const money = (n: number, c: string | null) => `${n.toLocaleString("ro-RO")} ${c === "EUR" || !c ? "€" : c}`;

function describe(field: keyof ExtractedRequest, value: unknown, currency: string | null): string {
  switch (field) {
    case "currency": return `moneda ${String(value)}`;
    case "budget_min": return `buget min ${money(value as number, currency)}`;
    case "budget_max": return `buget max ${money(value as number, currency)}`;
    case "rooms_min": return `minimum ${value} camere`;
    case "rooms_max": return `maximum ${value} camere`;
    case "surface_min": return `suprafață minimă ${value} mp`;
    case "cities": return `localitatea ${(value as string[]).join(", ")}`;
    case "areas": return `zona ${(value as string[]).join(", ")}`;
    case "kind": return value === "rent" ? "vrea să închirieze" : "vrea să cumpere";
    case "wants_parking": return "vrea parcare";
    case "wants_balcony": return "vrea balcon";
    case "furnished": return value ? "vrea mobilat" : "vrea nemobilat";
    case "pets_allowed": return "are animale de companie";
    case "term": return `termen: ${value}`;
    case "property_type": return `tip proprietate: ${value}`;
    default: return `${field}: ${String(value)}`;
  }
}

/** Diferențele propuse față de cererea existentă; cererea nu se modifică. */
export function diffRequest(existing: RequestLike, e: ExtractedRequest): ProposedChange[] {
  const changes: ProposedChange[] = [];
  for (const field of Object.keys(e) as (keyof ExtractedRequest)[]) {
    const value = e[field];
    if (value === null || (Array.isArray(value) && value.length === 0)) continue;
    const current = existing[field];
    if (Array.isArray(value)) {
      const have = new Set(((current as string[] | null) ?? []).map(fold));
      const missing = value.filter((v) => !have.has(fold(v)));
      if (missing.length) changes.push({ field, value: missing, text: `Clientul a menționat ${describe(field, missing, e.currency)}` });
    } else if (current !== value) {
      changes.push({ field, value, text: `Clientul a menționat ${describe(field, value, e.currency ?? (existing.currency as string | null) ?? null)}` });
    }
  }
  return changes;
}

/** Aplică diferențele aprobate de agent peste cererea existentă (liste: adăugare). */
export function applyChanges(existing: RequestLike, changes: ProposedChange[]): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const c of changes) {
    patch[c.field] = Array.isArray(c.value) ? [...new Set([...((existing[c.field] as string[] | null) ?? []), ...(c.value as string[])])] : c.value;
  }
  return patch;
}

export type DraftProperty = {
  title: string; transaction_kind: string; property_type: string; price: number | null; currency: string;
  rooms: number | null; surface: number | null; usable_surface: number | null; floor: number | null;
  city: string | null; balcony: boolean; parking: string | null; description: string | null;
  status?: string | null;
  district?: string | null; land_surface?: number | null;
  /** Linkul public al ofertei (publicOfferLink) sau null când oferta nu e publică. */
  public_link?: string | null;
};

/**
 * Ciorna e respinsă dacă menționează cifre (prețuri, suprafețe etc.) care nu
 * apar în datele proprietății sau în conversație.
 */
export function sanitizeDraft(draft: string | null | undefined, property: DraftProperty | null, conversation: string): string | null {
  const text = draft?.trim();
  if (!text) return null;
  const allowed = new Set<number>([
    ...numbersIn(conversation),
    ...(property ? numbersIn([property.title, property.description ?? ""].join(" ")) : []),
    ...[property?.price, property?.rooms, property?.surface, property?.usable_surface, property?.floor].filter((n): n is number => typeof n === "number"),
  ]);
  const withoutTimes = text.replace(/\b\d{1,2}[:.]\d{2}\b/g, " ");
  for (const n of numbersIn(withoutTimes)) {
    if (n <= 31) continue; // ore, zile, numere mici de camere
    if (![...allowed].some((a) => Math.abs(a - n) < 0.5)) return null;
  }
  return text.slice(0, 1500);
}

const LEAD_NOUNS: Record<string, string> = {
  studio: "garsoniera", apartment: "apartamentul", house: "casa", villa: "vila", land: "terenul",
  commercial: "spațiul comercial", office: "biroul", industrial: "spațiul industrial", penthouse: "penthouse-ul", duplex: "duplexul",
};
const isStudio = (p: DraftProperty) => p.property_type === "studio" || (p.property_type === "apartment" && p.rooms === 1);
export const formatLeadPrice = (price: number, currency: string | null) => `${price.toLocaleString("ro-RO")} ${!currency || currency === "EUR" ? "€" : currency}`;
export const formatLeadSurface = (surface: number) => `${surface.toLocaleString("ro-RO")} mp`;

/**
 * Cum numește un agent proprietatea, cu articol hotărât: „garsoniera din Militari”,
 * „apartamentul cu 2 camere”, „terenul de 500 mp din Chiajna”. Niciodată „1 cameră”.
 */
export function leadPropertyPhrase(property: DraftProperty): string {
  let noun = isStudio(property) ? LEAD_NOUNS.studio! : LEAD_NOUNS[property.property_type] ?? "proprietatea";
  if (property.property_type === "apartment" && (property.rooms ?? 0) >= 2) noun += ` cu ${property.rooms} camere`;
  if (property.property_type === "land") {
    const area = property.land_surface ?? property.surface;
    if (typeof area === "number" && area > 0) noun += ` de ${formatLeadSurface(area)}`;
  }
  const place = property.district?.trim() || property.city?.trim();
  return place ? `${noun} din ${place}` : noun;
}

const INACTIVE = ["sold", "rented", "archived"];
export const isLeadOfferInactive = (property: DraftProperty | null) => INACTIVE.includes(property?.status ?? "");
const leadLink = (property: DraftProperty | null) => (property && !isLeadOfferInactive(property) ? property.public_link?.trim() || null : null);

/** Răspunsul fără AI sau când ciorna modelului e respinsă: scurt, vocea agenției, fără detalii nesolicitate. */
export function groundedLeadDraft(property: DraftProperty | null): string {
  if (!property) return "Bună ziua, vă mulțumim pentru mesaj. Cu ce informații vă putem ajuta?";
  if (isLeadOfferInactive(property)) {
    return `Bună ziua, ne-ați contactat pentru ${leadPropertyPhrase(property)}. Între timp, oferta nu mai este disponibilă, dar vă putem trimite oferte asemănătoare. Ce căutați exact?`;
  }
  const link = leadLink(property);
  return link
    ? `Bună ziua, ne-ați contactat pentru această ofertă ${link}. Cu ce informații vă putem ajuta?`
    : `Bună ziua, ne-ați contactat pentru ${leadPropertyPhrase(property)}. Cu ce informații vă putem ajuta?`;
}

export const LEAD_LINK_MARK = "{LINK}";
const ROBOTIC = /anuntul este activ|pretul afisat|inregistrat|proprietatea are|\b(?:1|o|una)\s+camer/;
const AVAILABILITY = /\bdisponibil[ae]?\b|\bliber[ae]?\b|\bse poate muta\b/;
const DATE_WORDS = /\b(?:azi|astazi|maine|poimaine|luni|marti|miercuri|joi|vineri|sambata|duminica|ianuarie|februarie|martie|aprilie|mai\s+\d|iunie|iulie|august|septembrie|octombrie|noiembrie|decembrie)\b|\b\d{1,2}[:.]\d{2}\b|\bora\s+\d/g;
const ADDRESS_WORDS = /\b(?:strada|str|bulevardul|bulevard|bd|bdul|b-dul|aleea|calea|soseaua|sos|nr|numarul|blocul|bloc|bl|scara|sc|ap)\b/g;

/**
 * Ciorna modelului: text liber, dar verificat. Linkul real înlocuiește marcajul
 * {LINK} o singură dată, orice alt URL e eliminat; cifre, adrese, date sau
 * disponibilitate care nu apar în date ori în conversație duc la respingere.
 */
export function validatedLeadDraft(raw: string | null | undefined, property: DraftProperty | null, conversation = ""): string | null {
  if (isLeadOfferInactive(property)) return null;
  let text = raw?.trim();
  if (!text) return null;
  text = text.replace(/(?:https?:\/\/|www\.)[^\s<>"')]+/gi, " ").replace(/\b[a-z0-9-]+\.(?:ro|com|net|org|eu|app)\b(?:\/\S*)?/gi, " ");
  const link = leadLink(property);
  const marks = text.split(LEAD_LINK_MARK).length - 1;
  if (link ? marks < 1 : marks > 0) return null;
  let seen = false;
  text = text.replace(/\{LINK\}/g, () => (seen ? " " : ((seen = true), LEAD_LINK_MARK)));
  text = text.replace(/\s+/g, " ").replace(/\s+([.,;!?])/g, "$1").trim();
  const prose = text.replace(LEAD_LINK_MARK, " ");
  if (text.length > 600 || !text.endsWith("?") || (prose.match(/[.!?]+(?:\s|$)/g)?.length ?? 0) > 4) return null;

  const data = [conversation, property?.title, property?.description, property?.city, property?.district].filter(Boolean).join(" ");
  if (!sanitizeDraft(prose, property, conversation)) return null;
  const allowed = [...numbersIn(data), ...[property?.price, property?.rooms, property?.surface, property?.usable_surface, property?.land_surface, property?.floor].filter((n): n is number => typeof n === "number")];
  if (numbersIn(prose).some((n) => !allowed.some((a) => Math.abs(a - n) < 0.5))) return null;
  const knownRooms = [...roomsIn(data), ...(property ? [isStudio(property) ? 1 : property.rooms] : [])];
  if (roomsIn(prose).some((n) => !knownRooms.includes(n))) return null;
  const folded = fold(prose);
  const known = fold(data);
  if (ROBOTIC.test(folded) || AVAILABILITY.test(folded)) return null;
  for (const re of [DATE_WORDS, ADDRESS_WORDS]) {
    for (const m of folded.matchAll(re)) if (!new RegExp(`(?:^|[^a-z0-9])${m[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:[^a-z0-9]|$)`).test(known)) return null;
  }
  if (property && isStudio(property) && /\bapartament/.test(folded)) return null;
  return link ? text.replace(LEAD_LINK_MARK, link) : text;
}

export const LEAD_AI_SYSTEM = `Ești asistentul Habitoo pentru agenți imobiliari din România. Primești un mesaj de la un client venit de pe un portal, eventual proprietatea din anunț și ultimele mesaje din conversație.
Răspunde DOAR cu un obiect JSON, fără alt text:
{"request":{"kind":"buy"|"rent"|null,"budget_min":number|null,"budget_max":number|null,"currency":"EUR"|"RON"|"USD"|null,"cities":string[],"areas":string[],"rooms_min":number|null,"rooms_max":number|null,"surface_min":number|null,"property_type":"apartment"|"studio"|"house"|"land"|"commercial"|"office"|null,"wants_parking":boolean|null,"wants_balcony":boolean|null,"furnished":boolean|null,"pets_allowed":boolean|null,"term":string|null},"intent":"viewing"|"question"|"negotiation"|"other","language":"ro"|"en"|...,"draft":string}
Reguli:
- În "request" pune doar ce a spus clientul explicit în mesaj. Orice altceva rămâne null sau listă goală. Nu deduce din proprietate.
- "intent": viewing = vrea să vadă proprietatea; question = întreabă ceva; negotiation = discută prețul; other = altceva.
- "draft": primul răspuns al agenției către client, scris ca de un om, în limba clientului (implicit română). Reguli pentru draft:
  - Foarte scurt: 1–3 fraze legate între ele, fără enumerări de câmpuri. Începe cu „Bună ziua,”. Vorbește agenția, la plural: „ne-ați contactat”, „vă putem ajuta”, „vă stăm la dispoziție”. Fără nume și fără semnătură.
  - Dacă primești "link_public": true, scrie marcajul {LINK} exact o dată, imediat după ce menționezi oferta (de exemplu „pentru această ofertă {LINK}”). Nu scrie niciun URL sau adresă de site; codul pune linkul real în locul marcajului. Dacă "link_public" este false, nu folosi marcajul și numește oferta cu textul din "denumire".
  - Dacă clientul a întrebat ceva concret și răspunsul se află în datele proprietății, răspunde scurt la întrebare, apoi pune întrebarea de final. Altfel nu înșira detalii nesolicitate (preț, camere, suprafață).
  - Încheie cu o întrebare deschisă.
  - Numește proprietatea exact ca în "denumire" (de exemplu „garsoniera din Militari”, „apartamentul cu 2 camere”, „casa”, „terenul”). Nu scrie niciodată „o cameră”, „1 cameră” sau „1 camere” și nu începe cu „Proprietatea are”. Prețul și suprafața se scriu exact ca în date („180.000 €”, „57 mp”).
  - Nu inventa nimic: nicio cifră, adresă, stradă, dată, zi, oră sau disponibilitate confirmată care nu apare în datele primite ori în conversație. Dacă informația lipsește, spune că reveniți cu detalii.
  - Fără formule de robot precum „Anunțul este activ în Habitoo”, „Prețul afișat este” sau „suprafața înregistrată”.
Exemple de ton (orientative, variază formularea):
- „Bună ziua, ne-ați contactat pentru această ofertă {LINK}. Cu ce informații vă putem ajuta?”
- „Bună ziua, vă mulțumim pentru mesaj legat de oferta {LINK}. Ce detalii v-ar fi de folos?”
- „Bună ziua, am primit solicitarea dumneavoastră pentru {LINK}. Doriți mai multe informații sau să stabilim o vizionare?”
- Fără link: „Bună ziua, ne-ați contactat pentru garsoniera din Militari. Cu ce informații vă putem ajuta?”`;

export function buildLeadAiRequest(input: { message: string; property: DraftProperty | null; history: { direction: string; body: string }[] }) {
  const p = input.property;
  const surface = p ? p.usable_surface ?? p.surface : null;
  const propertyText = p
    ? JSON.stringify({
      denumire: leadPropertyPhrase(p), link_public: Boolean(leadLink(p)), titlu: p.title, tranzactie: p.transaction_kind, tip: p.property_type,
      pret: p.price !== null ? formatLeadPrice(p.price, p.currency) : null,
      camere: p.rooms !== null && p.rooms >= 2 && p.property_type !== "land" ? p.rooms : null,
      suprafata: typeof surface === "number" ? formatLeadSurface(surface) : null,
      suprafata_teren: typeof p.land_surface === "number" ? formatLeadSurface(p.land_surface) : null,
      etaj: p.floor, zona: p.district ?? null, localitate: p.city, balcon: p.balcony, parcare: p.parking, stare: p.status ?? null,
      descriere: p.description?.slice(0, 1200) ?? null,
    })
    : "Nu există proprietate asociată.";
  const history = input.history.length
    ? input.history.map((m) => `${m.direction === "out" ? "Agent" : "Client"}: ${m.body.slice(0, 600)}`).join("\n")
    : "Nu există mesaje anterioare.";
  return {
    system: LEAD_AI_SYSTEM,
    messages: [{ role: "user" as const, content: `Proprietatea din anunț: ${propertyText}\n\nUltimele mesaje:\n${history}\n\nMesajul nou al clientului: """${input.message.slice(0, 3000)}"""` }],
    tools: [],
    maxOutputTokens: 1500,
  };
}
