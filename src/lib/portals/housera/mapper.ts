/**
 * Mapper Habitoo → payload Housera (funcție pură, fără rețea sau DB).
 *
 * O proprietate de vânzare și de închiriere devine două anunțuri Housera, câte
 * unul pe tranzacție, cu `external_ref` = `<id>-sale` / `<id>-rent` (folosit doar
 * în adresa `PUT /listings/ref/{ref}`, nu în corp). Se trimit numai coduri din
 * vocabularul primit; ce nu are o potrivire sigură devine eroare blocantă
 * (identitate, câmpuri obligatorii) sau se omite (dotări, valori opționale).
 */
import { publicCoords } from "@/lib/geo";
import { effectiveCommission, type AgencyCommissionDefaults } from "@/lib/property-commission";
import { houseraFieldApplies, houseraFieldValues, type HouseraSchema } from "./schema";

import { houseraUnitRef } from "./unit-link";
export type HouseraMapperProperty = {
  id: string;
  /** HC2: ansamblul unității și datele din care se face `unit_ref`. */
  development_id?: string | null;
  reference?: string | null;
  address_building?: string | null;
  address_staircase?: string | null;
  address_apartment?: string | null;
  property_type: string | null;
  category: string | null;
  destination?: string | null;
  flood_risk?: boolean | null;
  land_classification?: string | null;
  commercial_location?: string | null;
  for_sale: boolean;
  for_rent: boolean;
  title: string | null;
  description: string | null;
  lat: number | null;
  lng: number | null;
  location_precise?: boolean | null;
  city: string | null;
  county: string | null;
  district: string | null;
  street: string | null;
  address?: string | null;
  street_number: string | null;
  postal_code: string | null;
  price: number | null;
  currency: string | null;
  sale_price: number | null;
  sale_currency: string | null;
  rent_price: number | null;
  rent_currency: string | null;
  negotiable: boolean;
  usable_surface: number | null;
  surface: number | null;
  built_surface: number | null;
  land_surface: number | null;
  balcony_surface: number | null;
  terrace_surface: number | null;
  garden_surface: number | null;
  rooms: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  floor: number | null;
  building_floors: number | null;
  layout: string | null;
  build_year: number | null;
  construction_stage: string | null;
  has_attic: boolean;
  has_basement?: boolean | null;
  has_semi_basement?: boolean | null;
  heating: string | null;
  heating_systems: string[];
  energy_class: string | null;
  finish_state: string | null;
  features: string[];
  building_amenities: string[];
  appliances: string[];
  misc_features: string[];
  utilities: string[];
  views: string[];
  cooling_systems: string[];
  additional_spaces: string[];
  parking: string | null;
  bathroom_window: boolean;
  commission?: string | null;
};

/** Contextul mapării: emailul agentului, implicitele și TVA-ul agenției, aceleași la previzualizare și la trimitere. */
export type HouseraMapContext = {
  agentEmail: string | null; agency?: (AgencyCommissionDefaults & { commission_vat?: string | null }) | null; currentYear?: number;
  /** HC2: codul Housera al ansamblului proprietății, doar când unitatea se poate lega (publicat în mediul activ, neretras). */
  complexCode?: string | null;
  /** HC2: codul de ansamblu trimis ultima oară, per tranzacție (din oferta salvată); cere dezlegarea când legătura nu mai e valabilă. */
  linkedComplex?: Partial<Record<HouseraTransaction, string>> | null;
};

export type HouseraTransaction = "sale" | "rent";
/** `null` apare doar la `complex`: dezleagă unitatea de ansamblu. */
export type HouseraPayload = Record<string, string | number | boolean | string[] | null>;
export type HouseraListingDraft = {
  transaction: HouseraTransaction;
  externalRef: string;
  payload: HouseraPayload;
  errors: string[];
  warnings: string[];
};
export type HouseraMapResult = { listings: HouseraListingDraft[]; errors: string[]; warnings: string[] };

const norm = (v: string | null | undefined) =>
  (v ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
const txt = (v: string | null | undefined) => { const t = (v ?? "").trim(); return t ? t : null; };
const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const area = (v: number | null | undefined) => { const n = num(v); return n !== null && n > 0 ? Math.round(n * 100) / 100 : null; };

/** Lungime 1–100, litere, cifre și `. _ : / -` (identifiers.md). */
export const HOUSERA_REF_PATTERN = /^[A-Za-z0-9._:/-]{1,100}$/;
export function houseraExternalRef(propertyId: string, tx: HouseraTransaction): string {
  return `${propertyId}-${tx}`;
}

// ---------- Tip / subtip (mapare explicită, fără ghicit) ----------
const SUBTYPE_BY_CATEGORY: Record<string, Record<string, string>> = {
  apartment: { penthouse: "penthouse", duplex: "duplex", triplex: "triplex", garsoniera: "studio", studio: "studio", apartament: "standard", standard: "standard" },
  house: { vila: "villa", villa: "villa", duplex: "duplex", triplex: "triplex", individuala: "detached", "casa individuala": "detached", insiruita: "terraced", cuplata: "semi_detached", calcan: "semi_detached", conac: "mansion" },
  land: { constructii: "building", "teren constructii": "building", agricol: "agricultural", agricola: "agricultural", livada: "orchard", vie: "vineyard", pasune: "pasture", padure: "forest", industrial: "industrial", industriala: "industrial" },
  commercial: { birou: "offices", birouri: "offices", retail: "retail", horeca: "horeca", cabinet: "practice", "spatiu stradal": "retail", "hala comerciala": "retail_hall", mall: "retail", "spatiu nedestinat": "unassigned" },
  warehouse: { depozit: "standard", "hala industriala": "industrial_hall", "hala productie": "production_hall", "hala de productie": "production_hall", logistic: "logistics", logistica: "logistics", "spatiu logistic": "logistics", frigorifica: "cold_storage", "hala frigorifica": "cold_storage" },
};
const LAND_SUBTYPE_BY_DESTINATION: Record<string, string> = { agricola: "agricultural", agricol: "agricultural", construibil: "building", rezidentiala: "building", industriala: "industrial", padure: "forest", livada: "orchard", pasune: "pasture" };

function categoryTokens(p: HouseraMapperProperty): string[] {
  return (p.category ?? "").split(/[,;/|]/).map(norm).filter(Boolean);
}

export function houseraTypeFor(p: HouseraMapperProperty): { type: string; subtype: string | null; error?: string } | { type: null; subtype: null; error: string } {
  const pt = norm(p.property_type);
  const cats = categoryTokens(p);
  const fromCat = (type: string) => cats.map((c) => SUBTYPE_BY_CATEGORY[type]?.[c]).find(Boolean) ?? null;
  switch (pt) {
    case "studio": return { type: "apartment", subtype: "studio" };
    case "apartment": return { type: "apartment", subtype: fromCat("apartment") ?? "standard" };
    case "penthouse": case "duplex": return { type: "apartment", subtype: pt };
    case "villa":
    case "house": {
      const s = fromCat("house") ?? (pt === "villa" && cats.length === 0 ? "villa" : null);
      if (s) return { type: "house", subtype: s };
      return { type: "house", subtype: null, error: cats.length
        ? `Tipul casei „${p.category}” nu are corespondent ca subtip de casă în Housera. Publicarea pe Housera este blocată.`
        : "Subtipul casei lipsește: completează «Tip casă» în fișa proprietății." };
    }
    case "land": {
      const s = fromCat("land") ?? LAND_SUBTYPE_BY_DESTINATION[norm(p.destination)] ?? null;
      return s ? { type: "land", subtype: s } : { type: "land", subtype: null, error: "Subtipul terenului lipsește (construcții, agricol, livadă…): completează categoria sau destinația." };
    }
    case "office": return { type: "commercial", subtype: "offices" };
    case "commercial": {
      const s = fromCat("commercial");
      return s ? { type: "commercial", subtype: s } : { type: "commercial", subtype: null, error: "Subtipul spațiului comercial lipsește: completează «Tip spațiu» în detaliile anunțului." };
    }
    case "industrial": {
      const s = fromCat("warehouse");
      return s ? { type: "warehouse", subtype: s } : { type: "warehouse", subtype: null, error: "Subtipul halei lipsește: completează «Tip hală» în detaliile anunțului." };
    }
    default:
      return { type: null, subtype: null, error: `Tipul proprietății „${p.property_type ?? "lipsă"}” nu are corespondent sigur în Housera.` };
  }
}

function landClassification(p: HouseraMapperProperty): string | null {
  const own = norm(p.land_classification);
  if (own === "intravilan") return "inside_built_up_area";
  if (own === "extravilan") return "outside_built_up_area";
  const cats = categoryTokens(p);
  if (cats.includes("intravilan")) return "inside_built_up_area";
  if (cats.includes("extravilan")) return "outside_built_up_area";
  return null;
}

// ---------- Text ----------
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;
const DOMAIN = /\b[A-Za-z0-9-]+\.(?:ro|com|net|org|eu|info|biz|io)\b(?:\/\S*)?/gi;
const PHONE_CANDIDATE = /(?:\+|\b)\d[\d\s.\-()/]{7,18}\d\b/g;

function isPhone(s: string): boolean {
  const d = s.replace(/\D/g, "");
  if (d.length < 9 || d.length > 13) return false;
  return /^(?:0040|40|0)[237]/.test(d) || s.trim().startsWith("+");
}

/** Scoate telefoanele, emailurile și adresele web; `removed` spune ce s-a scos. */
export function stripHouseraContacts(input: string): { text: string; removed: Array<"telefon" | "email" | "link"> } {
  const removed = new Set<"telefon" | "email" | "link">();
  let out = input.replace(EMAIL, () => { removed.add("email"); return ""; });
  out = out.replace(URL_RE, () => { removed.add("link"); return ""; });
  out = out.replace(DOMAIN, () => { removed.add("link"); return ""; });
  out = out.replace(PHONE_CANDIDATE, (m) => { if (!isPhone(m)) return m; removed.add("telefon"); return ""; });
  out = out.replace(/[ \t]{2,}/g, " ").replace(/ +([,.;:!?])/g, "$1").replace(/\n{3,}/g, "\n\n").trim();
  return { text: out, removed: [...removed] };
}

function clip(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).trim();
}

// ---------- Specificații ----------
const PARTITIONING: Record<string, string> = { decomandat: "detached", semidecomandat: "semi_detached", nedecomandat: "undetached", circular: "circular", vagon: "railroad" };
const HEATING: Record<string, string> = {
  termoficare: "district", "centrala proprie": "gas", "pompa de caldura": "heat_pump",
  "soba teracota": "solid_fuel", "centrala pe lemne": "solid_fuel",
};
const ENERGY: Record<string, string> = { "a+": "a_plus", a0: "a0", a: "a", b: "b", c: "c", d: "d", e: "e", f: "f", g: "g" };
const CONDITION: Record<string, string> = { renovat: "renovated", buna: "good", "necesita renovare": "needs_renovation" };
const CONSTRUCTION_STATUS: Record<string, string> = {
  finalizata: "finished",
  "in constructie": "under_construction",
  "la rosu": "red",
  "la cheie": "finished",
  semifinisata: "semi_finished",
  proiect: "project",
};
const CONSTRUCTION_STAGE_MISSING = "Stadiul construcției lipsește: completează «Stadiu construcție» în fișa proprietății.";
const COMMERCIAL_LOCATION: Record<string, string> = {
  "spatiu stradal": "street",
  "mall / centru comercial": "mall",
  "cladire de birouri": "office_building",
  "cladire mixta": "mixed",
  "parter de bloc": "block_ground",
  "cladire independenta": "standalone_building",
};

/** Etichete Habitoo (orice listă de dotări) → coduri din catalogul Housera. */
const FEATURES: Record<string, string> = {
  interfon: "intercom", videointerfon: "video_intercom", "supraveghere video": "cctv", lift: "elevator",
  sauna: "sauna", curte: "yard", "curte comuna": "shared_yard", gradina: "garden",
  "piscina interioara": "indoor_pool", "piscina exterioara": "outdoor_pool", uscatorie: "shared_laundry",
  "masina de spalat rufe": "washing_machine", "masina de spalat vase": "dishwasher",
  jacuzzi: "jacuzzi", semineu: "fireplace", "senzor de fum": "smoke_detectors", "sistem de alarma": "alarm",
  "telecomanda poarta garaj": "garage_door_remote", "telecomanda poarta acces auto": "automatic_gate",
  "aer conditionat": "ac", "curent electric": "utility_electricity", apa: "utility_water_mains",
  canalizare: "utility_sewage", gaz: "utility_gas", put: "well", "fosa septica": "septic_tank",
  "curent trifazic": "utility_three_phase", "fibra optica": "fiber_internet", "sistem irigatie": "irrigation_system",
  panoramica: "panoramic_view", "spre lac": "lake_view", "spre mare": "sea_view", "spre munte": "mountain_view",
  "spre padure": "forest_view", terasa: "terrace", "wc serviciu": "extra_toilet", "boxa la subsol": "storage_unit",
  pivnita: "basement", dressing: "walk_in_closet", "incalzire pardoseala": "underfloor_heating", balcon: "balcony",
  garaj: "garage", "parcare subterana": "underground_parking", "parcare supraterana": "parking_open", "loc de parcare": "parking_open",
};

/** Toate codurile pe care le poate produce maparea (pentru semnalarea celor retrase/scoase). */
export function houseraMappingCodes(): Array<{ kind: string; code: string }> {
  const out: Array<{ kind: string; code: string }> = [];
  for (const t of Object.values(SUBTYPE_BY_CATEGORY)) for (const c of Object.values(t)) out.push({ kind: "subtype", code: c });
  for (const c of Object.values(FEATURES)) out.push({ kind: "feature", code: c });
  for (const c of Object.values(PARTITIONING)) out.push({ kind: "value:partitioning", code: c });
  for (const c of Object.values(HEATING)) out.push({ kind: "value:heating_types", code: c });
  for (const c of Object.values(ENERGY)) out.push({ kind: "value:energy_certificate", code: c });
  for (const c of Object.values(CONDITION)) out.push({ kind: "value:condition", code: c });
  for (const c of Object.values(CONSTRUCTION_STATUS)) out.push({ kind: "value:construction_status", code: c });
  for (const c of ["inside_built_up_area", "outside_built_up_area"]) out.push({ kind: "value:land_classification", code: c });
  for (const c of ["attic", "none"]) out.push({ kind: "value:attic", code: c });
  for (const c of ["basement", "semi_basement", "none"]) out.push({ kind: "value:underground_levels", code: c });
  for (const c of Object.values(COMMERCIAL_LOCATION)) out.push({ kind: "value:commercial_location", code: c });
  for (const f of MAPPED_FIELDS) out.push({ kind: "field", code: f });
  const seen = new Set<string>();
  return out.filter((x) => { const k = `${x.kind}:${x.code}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

const MAPPED_FIELDS = [
  "type", "subtype", "transaction", "title", "description", "content_locale", "latitude", "longitude", "city", "street",
  "street_number", "location_precision", "county", "area", "postal_code", "country", "price", "price_currency", "negotiable", "usable_area_sqm",
  "built_area_sqm", "land_area_sqm", "surface_balconies", "surface_terrace", "surface_yard", "rooms", "bedrooms",
  "bathrooms", "floor", "total_floors", "partitioning", "year_built", "construction_status", "attic", "underground_levels", "heating_types", "energy_certificate",
  "condition", "flood_risk", "land_classification", "commercial_location", "features", "agent",
  "commission_percent", "commission_note", "no_commission", "commission_vat",
];
const COMMISSION_FIELDS = ["commission_percent", "commission_note", "no_commission"] as const;

export type HouseraCommissionTerms = { kind: "none" } | { kind: "percent"; percent: number } | { kind: "note"; note: string };

/**
 * HS2b (API 1.4.0): textul liber al comisionului → un singur câmp Housera.
 * „0” / „0%” = fără comision; un număr simplu sau primul număr urmat de „%” = procent; orice altceva = notă.
 * Un „0%” urmat de alt text rămâne notă: Housera refuză procentul 0, iar textul spune mai mult decât „fără comision”.
 */
export function houseraCommissionTerms(text: string): HouseraCommissionTerms {
  const t = text.trim();
  const parse = (v: string) => Math.round(Number(v.replace(",", ".")) * 100) / 100;
  const whole = /^(\d+(?:[.,]\d+)?)\s*%?$/.exec(t);
  if (whole) { const n = parse(whole[1]!); return n === 0 ? { kind: "none" } : { kind: "percent", percent: n }; }
  const hit = /(\d+(?:[.,]\d+)?)\s*%/.exec(t);
  if (hit) { const n = parse(hit[1]!); if (n > 0) return { kind: "percent", percent: n }; }
  return { kind: "note", note: t };
}

/** Codurile din maparea noastră care apar în `retired` / `withdrawn`. */
export function houseraAffectedCodes(schema: HouseraSchema) {
  const mine = houseraMappingCodes();
  const has = (kind: string, code: string) => mine.some((m) => m.code === code && m.kind === kind);
  return {
    retired: (schema.retired ?? []).filter((r) => has(r.kind, r.code)),
    withdrawn: (schema.withdrawn ?? []).filter((w) => has(w.kind, w.code)),
  };
}

// ---------- Strada din adresă ----------
const STREET_TYPES: Array<[RegExp, string]> = [
  [/^str(ada)?\.?$/i, "Strada"],
  [/^(bd|bdul|b-dul|bld|bulevardul)\.?$/i, "Bulevardul"],
  [/^(șos|sos|ș-sea|șoseaua|soseaua)\.?$/i, "Șoseaua"],
  [/^(cal|calea)\.?$/i, "Calea"],
  [/^(al|aleea)\.?$/i, "Aleea"],
  [/^(int|intr|intrarea)\.?$/i, "Intrarea"],
  [/^(spl|splaiul)\.?$/i, "Splaiul"],
  [/^(prel|prelungirea)\.?$/i, "Prelungirea"],
];
const capWord = (w: string) => w.split("-").map((x) => (x ? x[0].toLocaleUpperCase("ro") + x.slice(1).toLocaleLowerCase("ro") : x)).join("-");
export const HOUSERA_STREET_NUMBER = /^[A-Za-z0-9](?:[A-Za-z0-9 ./,-]*[A-Za-z0-9])?$/;

/** Pur: „Str. Mihai Eminescu nr. 5, Sector 1” → { street: "Strada Mihai Eminescu", number: "5" }. */
/** Normalizează orașul/județul/zona pentru București (comparare fără diacritice/majuscule). Doar în mapare. */
export function normalizeHouseraLocality(city: string | null | undefined, county: string | null | undefined, district: string | null | undefined): { city: string | null; county: string | null; area: string | null } {
  const fold = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const c = txt(city), k = txt(county), d = txt(district);
  const kOut = k && fold(k) === "bucuresti" ? "București" : k;
  if (!c) return { city: null, county: kOut, area: d };
  const f = fold(c).replace(/\./g, ". ").replace(/\s+/g, " ").trim();
  const m = /^(?:(?:municipiul|mun\.) )?(?:bucuresti)?(?: ?,? ?(?:sector|sectorul) (\d))?$/.exec(f);
  const isBuc = !!m && (f.includes("bucuresti") || !!m[1]);
  if (!isBuc) return { city: c, county: kOut, area: d };
  return { city: "București", county: "București", area: d ?? (m![1] ? `Sector ${m![1]}` : null) };
}

export function streetFromAddress(address: string | null | undefined): { street: string | null; number: string | null } {
  const head = (address ?? "").split(",")[0].replace(/\s+/g, " ").trim();
  if (!head) return { street: null, number: null };
  let rest = head;
  let number: string | null = null;
  const m = rest.match(/^(.*?)(?:\s+(?:nr\.?|num[ăa]r(?:ul)?)\s*|\s+)(\d+[A-Za-z]?(?:\s*\/\s*\d+[A-Za-z]?)?(?:\s*(?:bis|[A-Za-z]))?)$/i);
  if (m && m[1].trim()) { rest = m[1].trim(); number = m[2].replace(/\s*\/\s*/, "/").trim(); }
  rest = rest.replace(/\s+(?:nr\.?|num[ăa]r(?:ul)?)$/i, "").trim();
  const words = rest.split(" ").filter(Boolean);
  let prefix: string | null = null;
  if (words.length > 1 || (words.length === 1 && !STREET_TYPES.some(([r]) => r.test(words[0])))) {
    const hit = STREET_TYPES.find(([r]) => r.test(words[0]));
    if (hit) { prefix = hit[1]; words.shift(); }
  }
  const name = words.map(capWord).join(" ");
  if (!name || !/[\p{L}]/u.test(name)) return { street: null, number: null };
  const street = (prefix ? `${prefix} ${name}` : name).slice(0, 100);
  return { street, number };
}

// ---------- Text și locație (aceleași reguli la anunțuri și la ansambluri) ----------
export type HouseraTextFields = { title: string | null; description: string | null; errors: string[]; warnings: string[] };

/** Titlu 10–90 și descriere 30–5.000 de caractere, după scoaterea datelor de contact. */
export function houseraTextFields(titleRaw: string | null | undefined, descriptionRaw: string | null | undefined): HouseraTextFields {
  const out: HouseraTextFields = { title: null, description: null, errors: [], warnings: [] };
  const rawTitle = txt(titleRaw);
  if (rawTitle) {
    const s = stripHouseraContacts(rawTitle);
    if (s.removed.length) out.warnings.push(`Din titlu s-au scos: ${s.removed.join(", ")}.`);
    let title = s.text;
    if (title.length > 90) { title = clip(title, 90); out.warnings.push("Titlul a fost scurtat la 90 de caractere."); }
    if (title.length < 10) out.errors.push("Titlul trebuie să aibă cel puțin 10 caractere.");
    else out.title = title;
  } else out.errors.push("Titlul lipsește.");
  const rawDesc = txt(descriptionRaw);
  if (rawDesc) {
    const s = stripHouseraContacts(rawDesc);
    if (s.removed.length) out.warnings.push(`Din descriere s-au scos date de contact (${s.removed.join(", ")}); moderarea Housera le respinge.`);
    let d = s.text;
    if (d.length > 5000) { d = clip(d, 5000); out.warnings.push("Descrierea a fost scurtată la 5.000 de caractere."); }
    if (d.length < 30) out.errors.push("Descrierea trebuie să aibă cel puțin 30 de caractere (fără date de contact).");
    else out.description = d;
  } else out.errors.push("Descrierea lipsește.");
  return out;
}

export type HouseraLocationInput = Pick<HouseraMapperProperty, "id" | "lat" | "lng" | "location_precise" | "city" | "county" | "district" | "street" | "address" | "street_number" | "postal_code">;
export type HouseraLocationFields = {
  /** Câmpurile trimise mereu: coordonate publice, oraș, precizie, stradă și, la locație exactă, numărul. */
  fields: Record<string, string | number>;
  county: string | null;
  area: string | null;
  postalCode: string | null;
  errors: string[];
  warnings: string[];
};

export function houseraLocationFields(p: HouseraLocationInput, opts: { streetRequired: boolean }): HouseraLocationFields {
  const fields: Record<string, string | number> = {};
  const errors: string[] = [];
  const warnings: string[] = [];
  const rawLat = num(p.lat), rawLng = num(p.lng);
  const validCoords = rawLat !== null && rawLng !== null && Math.abs(rawLat) <= 90 && Math.abs(rawLng) <= 180 && !(rawLat === 0 && rawLng === 0);
  const coords = validCoords ? publicCoords(p) : null;
  const lat = coords?.lat ?? null, lng = coords?.lng ?? null;
  if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) errors.push("Coordonatele (latitudine/longitudine) lipsesc.");
  else { fields["latitude"] = lat; fields["longitude"] = lng; }
  const loc = normalizeHouseraLocality(p.city, p.county, p.district);
  const city = loc.city;
  if (!city) errors.push("Orașul lipsește."); else fields["city"] = city;
  const precise = p.location_precise === true;
  // Documented by https://api.housera.ro/ro/guides/location.md.
  fields["location_precision"] = precise ? "exact" : "approximate";
  // HS3 (API 1.4.0): Housera cere `street` la orice anunț și nu îl publică la `approximate`; numărul și
  // coordonatele exacte se trimit numai la locație exactă. Câmpul `address` nu se trimite niciodată.
  let street = txt(p.street);
  let sn = precise ? txt(p.street_number) : null;
  if (!street) {
    const parsed = streetFromAddress(p.address);
    if (parsed.street) {
      street = parsed.street;
      const number = precise ? parsed.number : null;
      if (!sn) sn = number;
      warnings.push(`Strada a fost preluată din adresă: «${parsed.street}» nr. «${number ?? "—"}». Verifică.`);
    }
  }
  if (street) fields["street"] = street.slice(0, 100);
  else if (opts.streetRequired) errors.push("Strada lipsește.");
  // „FN” (fără număr), în orice scriere, e refuzat de Housera cu `street_number_none`: nu se trimite.
  if (sn && /^f[\s./\\-]*n[\s.]*$/i.test(sn)) sn = null;
  if (sn) { if (/^[A-Za-z0-9](?:[A-Za-z0-9 ./,-]*[A-Za-z0-9])?$/.test(sn) && sn.length <= 16) fields["street_number"] = sn; else warnings.push("Numărul străzii nu respectă formatul Housera și a fost omis."); }
  let postalCode: string | null = null;
  const pc = txt(p.postal_code);
  if (pc) { if (/^\d{6}$/.test(pc)) postalCode = pc; else warnings.push("Codul poștal nu are 6 cifre și a fost omis."); }
  return { fields, county: loc.county, area: loc.area, postalCode, errors, warnings };
}

// ---------- Mapare ----------
export function mapPropertyToHousera(
  p: HouseraMapperProperty,
  schema: HouseraSchema,
  ctx: HouseraMapContext,
): HouseraMapResult {
  const transactions: HouseraTransaction[] = [];
  if (p.for_sale) transactions.push("sale");
  if (p.for_rent) transactions.push("rent");
  if (transactions.length === 0) {
    const e = ["Proprietatea nu este marcată nici de vânzare, nici de închiriere."];
    return { listings: [], errors: e, warnings: [] };
  }
  const listings = transactions.map((tx) => mapOne(p, schema, ctx, tx));
  return {
    listings,
    errors: listings.flatMap((l) => l.errors.map((e) => (listings.length > 1 ? `${txLabel(l.transaction)}: ${e}` : e))),
    warnings: listings.flatMap((l) => l.warnings.map((w) => (listings.length > 1 ? `${txLabel(l.transaction)}: ${w}` : w))),
  };
}

const txLabel = (tx: HouseraTransaction) => (tx === "sale" ? "Vânzare" : "Închiriere");

function mapOne(p: HouseraMapperProperty, schema: HouseraSchema, ctx: HouseraMapContext, tx: HouseraTransaction): HouseraListingDraft {
  const errors: string[] = [];
  const warnings: string[] = [];
  const payload: HouseraPayload = {};
  const externalRef = houseraExternalRef(p.id, tx);
  if (!HOUSERA_REF_PATTERN.test(externalRef)) errors.push("Identificatorul extern nu respectă formatul Housera.");

  const t = houseraTypeFor(p);
  if (t.error) errors.push(t.error);
  const typeDef = t.type ? schema.types.find((x) => x.code === t.type) : undefined;
  if (t.type && !typeDef) errors.push(`Tipul „${t.type}” nu există în nomenclatorul Housera.`);
  if (typeDef && !typeDef.transactions.includes(tx)) errors.push(`Housera nu acceptă ${tx === "sale" ? "vânzarea" : "închirierea"} pentru acest tip.`);
  if (typeDef && t.subtype && !(typeDef.subtypes ?? []).some((s) => s.code === t.subtype)) errors.push(`Subtipul „${t.subtype}” nu există în nomenclatorul Housera.`);
  if (!typeDef) return { transaction: tx, externalRef, payload, errors, warnings };
  const type = typeDef.code;
  payload["type"] = type;
  if (t.subtype) payload["subtype"] = t.subtype;
  payload["transaction"] = tx;

  const applies = (f: string) => houseraFieldApplies(schema, f, type, tx);
  const put = (f: string, v: string | number | boolean | string[] | null | undefined) => {
    if (v === null || v === undefined || (Array.isArray(v) && v.length === 0)) return;
    if (applies(f)) payload[f] = v;
  };
  const code = (f: string, v: string | null) => {
    if (!v) return null;
    const allowed = houseraFieldValues(schema, f, type);
    return allowed && allowed.includes(v) ? v : null;
  };

  // Text
  const text = houseraTextFields(p.title, p.description);
  errors.push(...text.errors);
  warnings.push(...text.warnings);
  if (text.title) payload["title"] = text.title;
  if (text.description) payload["description"] = text.description;
  payload["content_locale"] = "ro";

  // Locație
  const landClass = type === "land" ? landClassification(p) : null;
  const loc = houseraLocationFields(p, { streetRequired: !(type === "land" && landClass === "outside_built_up_area") });
  errors.push(...loc.errors);
  warnings.push(...loc.warnings);
  Object.assign(payload, loc.fields);
  put("county", loc.county);
  put("area", loc.area);
  put("postal_code", loc.postalCode);
  put("country", "RO");

  // Preț
  const rawPrice = tx === "sale" ? (num(p.sale_price) ?? num(p.price)) : (num(p.rent_price) ?? num(p.price));
  if (rawPrice === null || rawPrice <= 0) errors.push(`Prețul de ${tx === "sale" ? "vânzare" : "închiriere"} lipsește.`);
  else payload["price"] = Math.round(rawPrice);
  const cur = (txt(tx === "sale" ? p.sale_currency : p.rent_currency) ?? txt(p.currency) ?? "EUR").toUpperCase();
  if (!schema.currencies.includes(cur)) errors.push(`Moneda „${cur}” nu este acceptată de Housera.`);
  else payload["price_currency"] = cur;
  payload["negotiable"] = p.negotiable === true;

  // Suprafețe
  const usable = area(p.usable_surface) ?? area(p.surface);
  const built = area(p.built_surface);
  const land = area(p.land_surface);
  put("usable_area_sqm", usable);
  put("built_area_sqm", built);
  put("land_area_sqm", land);
  if (!usable && !["land", "house", "complex"].includes(type)) errors.push("Suprafața utilă lipsește.");
  if (!built && type === "house") errors.push("Suprafața construită lipsește.");
  if (!land && (type === "house" || type === "land")) errors.push("Suprafața terenului lipsește.");
  put("surface_balconies", area(p.balcony_surface));
  put("surface_terrace", area(p.terrace_surface));
  put("surface_yard", area(p.garden_surface));

  // Specificații
  const rooms = num(p.rooms), bedrooms = num(p.bedrooms), bathrooms = num(p.bathrooms);
  put("rooms", rooms === null ? null : Math.round(rooms));
  put("bedrooms", bedrooms === null ? null : Math.round(bedrooms));
  put("bathrooms", bathrooms === null ? null : Math.round(bathrooms));
  if (type === "apartment" || type === "house") {
    if (rooms === null) errors.push("Numărul de camere lipsește.");
    if (bedrooms === null) errors.push("Numărul de dormitoare lipsește.");
    if (bathrooms === null) errors.push("Numărul de băi lipsește.");
  }
  const floor = num(p.floor);
  put("floor", floor === null ? null : Math.round(floor));
  if (floor === null && (type === "apartment" || type === "room")) errors.push("Etajul lipsește.");
  const totalFloors = num(p.building_floors);
  put("total_floors", totalFloors === null ? null : Math.round(totalFloors));
  if (totalFloors === null && (type === "apartment" || type === "house")) errors.push("Numărul de etaje ale clădirii lipsește.");
  const part = code("partitioning", PARTITIONING[norm(p.layout)] ?? null);
  put("partitioning", part);
  if (!part && type === "apartment" && t.subtype !== "studio" && !(rooms !== null && rooms <= 1)) errors.push("Compartimentarea lipsește sau nu are corespondent în Housera.");
  const buildYear = num(p.build_year);
  put("year_built", buildYear);
  // HS7: stadiul se trimite numai prin nomenclator; anul trecut deduce doar stadiul lipsă, niciodată `condition`.
  if (applies("construction_status")) {
    const stage = txt(p.construction_stage);
    if (stage) put("construction_status", code("construction_status", CONSTRUCTION_STATUS[norm(stage)] ?? null));
    else if (buildYear !== null && buildYear <= (ctx.currentYear ?? new Date().getFullYear())) {
      put("construction_status", code("construction_status", "finished"));
    } else errors.push(CONSTRUCTION_STAGE_MISSING);
  }
  if (type === "house" || applies("attic")) put("attic", code("attic", p.has_attic ? "attic" : "none"));
  // API 1.4.0: obligatoriu la case; `none` nu se combină niciodată cu alt nivel.
  if (type === "house") {
    const levels = [p.has_basement === true ? "basement" : null, p.has_semi_basement === true ? "semi_basement" : null].filter((c): c is string => c !== null);
    put("underground_levels", (levels.length ? levels : ["none"]).filter((c) => code("underground_levels", c) !== null));
  }
  const heat = new Set<string>();
  for (const h of [p.heating, ...(p.heating_systems ?? [])]) { const c = code("heating_types", HEATING[norm(h)] ?? null); if (c) heat.add(c); }
  put("heating_types", [...heat]);
  put("energy_certificate", code("energy_certificate", ENERGY[norm(p.energy_class)] ?? null));
  put("condition", code("condition", CONDITION[norm(p.finish_state)] ?? null));

  // Obligatorii pe care Habitoo nu le are: nu inventăm.
  if (houseraFieldApplies(schema, "flood_risk", type, tx) && ["land", "house", "warehouse"].includes(type)) {
    if (typeof p.flood_risk === "boolean") payload["flood_risk"] = p.flood_risk;
    else errors.push("Declarația de risc de inundație lipsește: completează «Zonă cu risc de inundație» în fișa proprietății.");
  }
  if (type === "land") {
    if (landClass) put("land_classification", code("land_classification", landClass));
    else errors.push("Încadrarea terenului lipsește: completează «Încadrare teren» (Intravilan / Extravilan) în fișa proprietății.");
  }

  // HS4b (API 1.4.0): amplasarea comercială se declară explicit; nu se deduce din categorie sau alte câmpuri.
  if (type === "commercial" && applies("commercial_location")) {
    const commercialLocation = COMMERCIAL_LOCATION[norm(p.commercial_location)] ?? null;
    if (!commercialLocation) errors.push("Amplasarea lipsește: completează «Amplasare» în detaliile anunțului.");
    else if (!code("commercial_location", commercialLocation)) errors.push(`Amplasarea „${p.commercial_location}” nu există în nomenclatorul Housera. Alege o altă valoare în detaliile anunțului.`);
    else put("commercial_location", commercialLocation);
  }

  // Comision (HS2b): comisionul efectiv al tranzacției, într-un singur câmp.
  // Fără câmpurile de comision în nomenclator nu se trimite nimic și nu se cere nimic.
  if (COMMISSION_FIELDS.some(applies)) {
    const effective = effectiveCommission(p, ctx.agency, tx);
    if (!effective) errors.push("Comisionul lipsește: completează comisionul pe anunț sau comisionul implicit al agenției din Setări → Agenție.");
    else {
      const terms = houseraCommissionTerms(effective.value);
      if (terms.kind === "none") put("no_commission", true);
      else if (terms.kind === "note") put("commission_note", terms.note);
      else if (tx === "sale" && terms.percent > 20) errors.push(`Comisionul la vânzare nu poate depăși 20% (acum: ${String(terms.percent).replace(".", ",")}%). Corectează comisionul ${effective.source === "property" ? "de pe anunț" : "implicit al agenției din Setări → Agenție"}.`);
      else if (tx === "rent" && terms.percent > 100) errors.push(`Comisionul la închiriere nu poate depăși 100% (acum: ${String(terms.percent).replace(".", ",")}%). Corectează comisionul ${effective.source === "property" ? "de pe anunț" : "implicit al agenției din Setări → Agenție"}.`);
      else put("commission_percent", terms.percent);
    }
  }

  // HS2f: TVA numai alături de un procent sau o notă efectiv incluse în payload.
  if (payload["commission_percent"] !== undefined || payload["commission_note"] !== undefined) {
    if (ctx.agency?.commission_vat === "plus_vat") put("commission_vat", true);
    else if (ctx.agency?.commission_vat === "no_vat") put("commission_vat", false);
  }

  // Dotări
  const feats = new Set<string>();
  const catalog = new Map(schema.features.map((f) => [f.code, f]));
  const withdrawn = new Set((schema.withdrawn ?? []).filter((w) => w.kind === "feature").map((w) => w.code));
  const sources = [p.features, p.building_amenities, p.appliances, p.misc_features, p.utilities, p.views, p.cooling_systems, p.additional_spaces, p.heating_systems, [p.parking ?? ""]];
  for (const list of sources) for (const raw of list ?? []) {
    const c = FEATURES[norm(raw)] ?? (catalog.has(raw) ? raw : null);
    if (c) feats.add(c);
  }
  if (p.bathroom_window) feats.add("bathroom_window");
  const okFeats = [...feats].filter((c) => {
    if (withdrawn.has(c)) return false;
    const f = catalog.get(c);
    if (!f) return false;
    if (Array.isArray(f.types) && !f.types.includes(type)) return false;
    if (Array.isArray(f.transactions) && !f.transactions.includes(tx)) return false;
    return true;
  });
  put("features", okFeats.sort());

  // Ansamblu (HC2): legarea se trimite doar cu un cod valabil; `null` doar ca să desfacă o legătură trimisă de noi.
  const complexCode = p.development_id ? txt(ctx.complexCode) : null;
  if (complexCode) {
    payload["complex"] = complexCode;
    payload["unit_ref"] = houseraUnitRef(p);
  } else if (ctx.linkedComplex?.[tx]) payload["complex"] = null;

  // Agent
  const email = txt(ctx.agentEmail);
  if (email) payload["agent"] = email;
  else warnings.push("Agentul responsabil nu are email; anunțul va rămâne pe contul agenției.");

  return { transaction: tx, externalRef, payload, errors, warnings };
}
