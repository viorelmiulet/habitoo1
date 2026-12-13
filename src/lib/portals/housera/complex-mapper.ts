/**
 * Mapper Habitoo → payload Housera pentru un ansamblu (`type: complex`). Funcție pură,
 * fără rețea sau DB. Ghid: https://api.housera.ro/ro/guides/complex.md.
 *
 * HC1: se publică doar ansamblul. Unitățile nu se leagă aici (`complex`, `unit_ref` nu se trimit),
 * iar `price` nu se trimite niciodată: îl calculează Housera din tipurile de unități.
 * HC1b: comisionul vine din implicitul agenției la vânzare, cu regulile anunțurilor; `agent` = emailul responsabilului.
 */
import { houseraFieldApplies, houseraFieldValues, type HouseraSchema } from "./schema";
import { HOUSERA_REF_PATTERN, houseraCommissionTerms, houseraLocationFields, houseraTextFields } from "./mapper";
import { agencyDefaultCommission, type AgencyCommissionDefaults } from "@/lib/property-commission";

export type HouseraComplexDevelopment = {
  id: string;
  name: string | null;
  description: string | null;
  city: string | null;
  county: string | null;
  district: string | null;
  street: string | null;
  street_number: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  location_precise: boolean | null;
  construction_stage: string | null;
  delivery_date: string | null;
  floors_count: number | null;
  total_units: number | null;
  area_from: number | null;
  area_to: number | null;
  price_from: number | null;
  currency: string | null;
};

export type HouseraComplexUnit = {
  property_type: string | null;
  category: string | null;
  status?: string | null;
  deleted_at?: string | null;
  for_sale?: boolean | null;
  rooms: number | null;
  usable_surface: number | null;
  surface: number | null;
  built_surface: number | null;
  price: number | null;
  sale_price: number | null;
  currency?: string | null;
  sale_currency?: string | null;
  building_floors: number | null;
  has_attic?: boolean | null;
  has_basement?: boolean | null;
  has_semi_basement?: boolean | null;
};

export type HouseraUnitTypeRow = {
  kind: string;
  rooms?: number;
  area_sqm?: number;
  area_sqm_to?: number;
  units_count: number;
  price_from?: number;
  underground_levels?: string[];
  total_floors?: number;
  attic?: string;
};
export type HouseraComplexPayload = Record<string, string | number | boolean | string[] | HouseraUnitTypeRow[]>;
export type HouseraComplexDraft = { externalRef: string; payload: HouseraComplexPayload; errors: string[]; warnings: string[] };

export const HOUSERA_COMPLEX_MAX_UNIT_TYPES = 50;
export const HOUSERA_COMPLEX_FLOORS_MISSING = "Numărul de etaje al ansamblului lipsește: completează «Etaje» în fișa ansamblului.";
export const HOUSERA_COMPLEX_STAGE_MISSING = "Stadiul ansamblului lipsește: completează «Stadiu construcție» în fișa ansamblului.";
export const HOUSERA_COMPLEX_DELIVERY_MISSING = "Termenul de livrare al ansamblului lipsește: completează «Data livrării» în fișa ansamblului.";
export const HOUSERA_COMPLEX_DELIVERY_PAST = "Termenul de livrare al ansamblului este în trecut: actualizează «Data livrării» sau schimbă stadiul ansamblului în «Finalizată».";
export const HOUSERA_COMPLEX_NO_COMPLETE_TYPE = "Ansamblul nu are nicio unitate cu suprafață, preț și număr de unități: completează suprafața și prețul de vânzare la unități sau «Suprafață minimă (m²)», «Preț minim — suprascriere» și «Număr total unități» în fișa ansamblului.";
export const HOUSERA_COMPLEX_COMMISSION_MISSING = "Comisionul lipsește: completează comisionul implicit la vânzare al agenției din Setări → Agenție.";
export const HOUSERA_COMPLEX_NO_AGENT = "Ansamblul nu are agent responsabil cu email; rămâne pe contul agenției.";
const COMMISSION_FIELDS = ["commission_percent", "commission_note", "no_commission"] as const;
export type HouseraComplexContext = {
  now?: Date;
  /** Implicitele de comision și TVA ale agenției, din aceeași sursă ca la anunțuri. */
  agency?: (AgencyCommissionDefaults & { commission_vat?: string | null }) | null;
  /** Emailul utilizatorului din `developments.assigned_to`. */
  agentEmail?: string | null;
};
export const HOUSERA_COMPLEX_HOUSE_REGIME_MISSING = "Regimul de înălțime al caselor lipsește: completează «Număr de etaje» la unitățile de tip casă din ansamblu.";

/** `dev-<id>`: referința ansamblului în `PUT /listings/ref/{ref}`. */
export function houseraComplexRef(developmentId: string): string {
  return `dev-${developmentId}`;
}
const COMPLEX_REF = /^dev-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
/** Id-ul ansamblului dintr-o referință `dev-<id>`; `null` pentru referințele anunțurilor. */
export function houseraComplexDevelopmentId(ref: string | null | undefined): string | null {
  return COMPLEX_REF.exec(ref ?? "")?.[1]?.toLowerCase() ?? null;
}

const norm = (v: string | null | undefined) =>
  (v ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const area = (v: number | null | undefined) => { const n = num(v); return n !== null && n >= 1 && n <= 10_000 ? Math.round(n * 100) / 100 : null; };

const PROJECT_STAGE: Record<string, string> = {
  finalizata: "finished",
  "la cheie": "finished",
  "in constructie": "under_construction",
  "la rosu": "under_construction",
  semifinisata: "under_construction",
  proiect: "launch",
};

/** Felurile de unități din ghid, în ordinea în care apar pe rânduri. */
const KIND_ORDER = ["studio", "apartment", "penthouse", "duplex", "triplex", "house", "villa", "commercial", "office", "parking", "storage"] as const;
type Kind = (typeof KIND_ORDER)[number];
const NO_ROOMS: ReadonlySet<Kind> = new Set<Kind>(["commercial", "office", "parking", "storage"]);

type UnitKind = { kind: Kind; house: boolean };

/** Felul unității după tipul și categoria proprietății; `null` = nu are corespondent (teren, hală). */
export function houseraUnitKind(u: Pick<HouseraComplexUnit, "property_type" | "category">): UnitKind | null {
  const pt = norm(u.property_type);
  const cats = (u.category ?? "").split(/[,;/|]/).map(norm).filter(Boolean);
  const has = (...names: string[]) => names.some((n) => cats.includes(n));
  switch (pt) {
    case "studio": return { kind: "studio", house: false };
    case "apartment":
      if (has("penthouse")) return { kind: "penthouse", house: false };
      if (has("duplex")) return { kind: "duplex", house: false };
      if (has("triplex")) return { kind: "triplex", house: false };
      if (has("garsoniera", "studio")) return { kind: "studio", house: false };
      return { kind: "apartment", house: false };
    case "penthouse": return { kind: "penthouse", house: false };
    case "duplex": return { kind: "duplex", house: false };
    case "house":
    case "villa":
      if (has("duplex")) return { kind: "duplex", house: true };
      if (has("triplex")) return { kind: "triplex", house: true };
      return { kind: pt === "villa" || has("vila", "villa") ? "villa" : "house", house: true };
    case "commercial": return { kind: "commercial", house: false };
    case "office": return { kind: "office", house: false };
    case "parking": case "garage": return { kind: "parking", house: false };
    case "storage": return { kind: "storage", house: false };
    default: return null;
  }
}

function mostFrequent<T extends string | number>(values: T[]): { value: T | null; mixed: boolean } {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  return { value: sorted[0]?.[0] ?? null, mixed: sorted.length > 1 };
}

/** Trimestrul (1–4) și anul unei date `YYYY-MM-DD`. */
function quarterOf(date: string | null | undefined): { quarter: number; year: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date ?? "");
  if (!m) return null;
  const year = Number(m[1]), month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return { quarter: Math.floor((month - 1) / 3) + 1, year };
}

export function mapDevelopmentToHouseraComplex(
  d: HouseraComplexDevelopment,
  allUnits: HouseraComplexUnit[],
  schema: HouseraSchema,
  ctx: HouseraComplexContext = {},
): HouseraComplexDraft {
  const errors: string[] = [];
  const warnings: string[] = [];
  const payload: HouseraComplexPayload = {};
  const externalRef = houseraComplexRef(d.id);
  if (!HOUSERA_REF_PATTERN.test(externalRef)) errors.push("Identificatorul extern nu respectă formatul Housera.");
  const typeDef = schema.types.find((t) => t.code === "complex");
  if (!typeDef || !typeDef.transactions.includes("sale")) {
    errors.push("Nomenclatorul Housera nu acceptă ansambluri de vânzare.");
    return { externalRef, payload, errors, warnings };
  }
  payload["type"] = "complex";
  payload["transaction"] = "sale";
  const applies = (f: string) => houseraFieldApplies(schema, f, "complex", "sale");
  const put = (f: string, v: string | number | boolean | string[] | HouseraUnitTypeRow[] | null | undefined) => {
    if (v === null || v === undefined || (Array.isArray(v) && v.length === 0)) return;
    if (applies(f)) payload[f] = v;
  };
  const code = (f: string, v: string | null) => {
    if (!v) return null;
    const allowed = houseraFieldValues(schema, f, "complex");
    return allowed && allowed.includes(v) ? v : null;
  };
  const now = ctx.now ?? new Date();
  const currentYear = now.getUTCFullYear();
  const currentQuarter = Math.floor(now.getUTCMonth() / 3) + 1;

  // Text: aceleași reguli ca la anunțuri; titlul vine din numele ansamblului.
  const text = houseraTextFields(d.name, d.description);
  errors.push(...text.errors.map((e) => e
    .replace(/^Titlul lipsește\.$/, "Numele ansamblului lipsește.")
    .replace(/^Titlul trebuie/, "Numele ansamblului trebuie")
    .replace(/^Descrierea lipsește\.$/, "Descrierea ansamblului lipsește.")
    .replace(/^Descrierea trebuie/, "Descrierea ansamblului trebuie")));
  warnings.push(...text.warnings);
  if (text.title) payload["title"] = text.title;
  if (text.description) payload["description"] = text.description;
  payload["content_locale"] = "ro";

  // Locație: aceeași regulă ca la anunțuri (strada obligatorie, numărul doar la locație exactă).
  const loc = houseraLocationFields({ ...d, postal_code: null }, { streetRequired: true });
  errors.push(...loc.errors);
  warnings.push(...loc.warnings);
  Object.assign(payload, loc.fields);
  put("county", loc.county);
  put("area", loc.area);
  put("country", "RO");

  // Unitățile ansamblului: nearhivate și neșterse, cu un fel de unitate cunoscut de Housera.
  const units = allUnits.filter((u) => !u.deleted_at && u.status !== "archived");
  const known = units.flatMap((u) => { const k = houseraUnitKind(u); return k ? [{ u, ...k }] : []; });
  if (known.length < units.length) warnings.push(`${units.length - known.length} ${units.length - known.length === 1 ? "unitate nu are" : "unități nu au"} un tip de unitate Housera (teren, hală) și nu ${units.length - known.length === 1 ? "apare" : "apar"} în lista de tipuri.`);
  const dwellings = known.filter((k) => !NO_ROOMS.has(k.kind));
  const houses = dwellings.length > 0 && dwellings.every((k) => k.house);
  const mode = code("complex_mode", houses ? "houses" : "blocks");
  if (!mode) errors.push("Tipul de ansamblu nu există în nomenclatorul Housera.");
  else put("complex_mode", mode);

  // Regimul de înălțime al blocurilor.
  if (!houses) {
    const floors = num(d.floors_count);
    if (floors === null) errors.push(HOUSERA_COMPLEX_FLOORS_MISSING);
    else if (floors < 0 || floors > 200) errors.push("Numărul de etaje al ansamblului trebuie să fie între 0 și 200: corectează «Etaje» în fișa ansamblului.");
    else {
      put("reg_p", 1);
      put("reg_e", Math.round(floors));
      put("reg_s", 0);
      put("reg_d", 0);
      put("top_level", code("top_level", "none"));
    }
  }

  // Stadiu și livrare.
  const rawStage = (d.construction_stage ?? "").trim();
  const stage = rawStage ? code("project_stage", PROJECT_STAGE[norm(rawStage)] ?? null) : null;
  if (!rawStage) errors.push(HOUSERA_COMPLEX_STAGE_MISSING);
  else if (!stage) errors.push(`Stadiul ansamblului „${rawStage}” nu are corespondent în Housera. Alege alt stadiu în fișa ansamblului.`);
  else put("project_stage", stage);
  const delivery = quarterOf(d.delivery_date);
  if (stage === "launch" || stage === "under_construction") {
    if (!delivery) errors.push(HOUSERA_COMPLEX_DELIVERY_MISSING);
    else if (delivery.year < currentYear || (delivery.year === currentYear && delivery.quarter < currentQuarter)) errors.push(HOUSERA_COMPLEX_DELIVERY_PAST);
    else if (delivery.year > currentYear + 10) errors.push(`Termenul de livrare al ansamblului este prea îndepărtat: Housera acceptă cel mult anul ${currentYear + 10}.`);
    else { put("delivery_quarter", delivery.quarter); put("delivery_year", delivery.year); }
  } else if (stage === "finished" && delivery && delivery.year >= 2000 && delivery.year <= currentYear) {
    put("year_built", delivery.year);
  }

  // Monedă (fără `price`: îl calculează Housera).
  const cur = ((d.currency ?? "").trim() || "EUR").toUpperCase();
  if (!schema.currencies.includes(cur)) errors.push(`Moneda „${cur}” nu este acceptată de Housera.`);
  else put("price_currency", cur);

  // Tipurile de unități.
  if (applies("unit_types")) {
    const groups = new Map<string, { kind: Kind; house: boolean; rooms: number | null; units: HouseraComplexUnit[] }>();
    for (const k of known) {
      const r = num(k.u.rooms);
      const rooms = NO_ROOMS.has(k.kind) ? null : k.kind === "studio" ? 1 : r !== null && r >= 0 && r <= 20 ? Math.round(r) : null;
      const key = `${k.kind}|${rooms ?? ""}`;
      const g = groups.get(key) ?? { kind: k.kind, house: k.house, rooms, units: [] };
      g.units.push(k.u);
      groups.set(key, g);
    }
    let otherCurrency = 0;
    let rows: HouseraUnitTypeRow[] = [...groups.values()].map((g) => {
      const areas = g.units.map((u) => (g.house ? area(u.built_surface) : area(u.usable_surface) ?? area(u.surface))).filter((v): v is number => v !== null);
      const prices = g.units.flatMap((u) => {
        if (u.for_sale === false) return [];
        const p = num(u.sale_price) ?? num(u.price);
        if (p === null || p <= 0) return [];
        const c = ((u.sale_currency ?? u.currency ?? "").trim() || cur).toUpperCase();
        if (c !== cur) { otherCurrency++; return []; }
        return [Math.round(p)];
      });
      const row: HouseraUnitTypeRow = { kind: g.kind, units_count: g.units.length };
      if (g.rooms !== null) row.rooms = g.rooms;
      if (areas.length) {
        row.area_sqm = Math.min(...areas);
        const max = Math.max(...areas);
        if (max !== row.area_sqm) row.area_sqm_to = max;
      }
      if (prices.length) row.price_from = Math.min(...prices);
      if (houses) {
        const floors = mostFrequent(g.units.map((u) => num(u.building_floors)).filter((v): v is number => v !== null && v >= 0 && v <= 10).map(Math.round));
        if (floors.value !== null) {
          const withFloors = g.units.filter((u) => num(u.building_floors) !== null);
          const under = mostFrequent(withFloors.map((u) => [u.has_semi_basement === true ? "semi_basement" : null, u.has_basement === true ? "basement" : null].filter(Boolean).join("+") || "none"));
          const attic = mostFrequent(withFloors.map((u) => (u.has_attic === true ? "attic" : "none")));
          if (floors.mixed || under.mixed || attic.mixed) warnings.push(`Casele de tip „${g.kind}”${g.rooms !== null ? ` cu ${g.rooms} camere` : ""} au regimuri de înălțime diferite; s-a trimis cel mai des întâlnit.`);
          const levels = (under.value ?? "none").split("+").filter((c) => code("underground_levels", c) !== null || !houseraFieldValues(schema, "underground_levels", "complex"));
          row.total_floors = floors.value;
          row.underground_levels = levels.length ? levels : ["none"];
          row.attic = attic.value ?? "none";
        }
      }
      return row;
    });
    if (otherCurrency) warnings.push(`${otherCurrency} ${otherCurrency === 1 ? "unitate are" : "unități au"} prețul în altă monedă decât ansamblul și nu intră în prețul de pornire.`);
    if (!rows.length) {
      // Fără unități utilizabile: un singur rând din datele ansamblului.
      const from = area(d.area_from), to = area(d.area_to);
      const count = num(d.total_units), price = num(d.price_from);
      const row: HouseraUnitTypeRow = { kind: "apartment", units_count: count !== null && count >= 1 ? Math.min(Math.round(count), 10_000) : 0 };
      if (from !== null) { row.area_sqm = from; if (to !== null && to > from) row.area_sqm_to = to; }
      if (price !== null && price > 0) row.price_from = Math.round(price);
      rows = [row];
    }
    const complete = (r: HouseraUnitTypeRow) => r.area_sqm !== undefined && r.units_count >= 1 && r.price_from !== undefined;
    if (!rows.some(complete)) errors.push(HOUSERA_COMPLEX_NO_COMPLETE_TYPE);
    if (houses && rows.some((r) => r.total_floors === undefined)) errors.push(HOUSERA_COMPLEX_HOUSE_REGIME_MISSING);
    rows = rows.filter((r) => r.units_count >= 1);
    if (rows.length > HOUSERA_COMPLEX_MAX_UNIT_TYPES) {
      warnings.push(`Housera acceptă cel mult ${HOUSERA_COMPLEX_MAX_UNIT_TYPES} de tipuri de unități; au fost trimise cele cu cele mai multe unități.`);
      rows = [...rows].sort((a, b) => b.units_count - a.units_count).slice(0, HOUSERA_COMPLEX_MAX_UNIT_TYPES);
    }
    rows.sort((a, b) => KIND_ORDER.indexOf(a.kind as Kind) - KIND_ORDER.indexOf(b.kind as Kind) || (a.rooms ?? -1) - (b.rooms ?? -1));
    put("unit_types", rows);
  } else errors.push("Nomenclatorul Housera nu are tipurile de unități ale ansamblului.");

  // Comision (HC1b): implicitul agenției la vânzare, cu regulile anunțurilor (un singur câmp, cel mult 20%).
  // Fără câmpurile de comision în nomenclator nu se trimite nimic și nu se cere nimic.
  if (COMMISSION_FIELDS.some(applies)) {
    const commission = agencyDefaultCommission(ctx.agency, "sale");
    if (commission === null) errors.push(HOUSERA_COMPLEX_COMMISSION_MISSING);
    else {
      const terms = houseraCommissionTerms(commission);
      if (terms.kind === "none") put("no_commission", true);
      else if (terms.kind === "note") put("commission_note", terms.note);
      else if (terms.percent > 20) errors.push(`Comisionul la vânzare nu poate depăși 20% (acum: ${String(terms.percent).replace(".", ",")}%). Corectează comisionul implicit al agenției din Setări → Agenție.`);
      else put("commission_percent", terms.percent);
    }
  }
  // TVA numai alături de un procent sau o notă efectiv incluse în payload.
  if (payload["commission_percent"] !== undefined || payload["commission_note"] !== undefined) {
    if (ctx.agency?.commission_vat === "plus_vat") put("commission_vat", true);
    else if (ctx.agency?.commission_vat === "no_vat") put("commission_vat", false);
  }

  // Agent: emailul responsabilului ansamblului; fără el ansamblul rămâne pe contul agenției.
  const email = (ctx.agentEmail ?? "").trim();
  if (email) payload["agent"] = email;
  else warnings.push(HOUSERA_COMPLEX_NO_AGENT);

  return { externalRef, payload, errors, warnings };
}
