/**
 * Feed XML în formatul PropertyBook v1.4 (pur: fără DB, fără rețea).
 * Numele tag-urilor sunt exact cele din specificația portalului, inclusiv
 * greșelile de scriere (`appartment`, `air_conditionning`, `heatting_system`,
 * `wather`). Un câmp fără valoare se omite; nimic nu se deduce sau inventează.
 */
import { kyeroDate, xmlEscape } from "@/lib/portals/bazaruldecase/kyero";

export const PROPERTYBOOK_VERSION = "1.4";
export const PROPERTYBOOK_HEADERS: Record<string, string> = {
  "content-type": "application/xml; charset=utf-8",
  "cache-control": "no-cache, must-revalidate",
};
export const propertybookXmlPath = (portal: string) => `/api/public/portal/v1/${portal}/propertybook.xml`;

/** Tipul Habitoo → `property_type`/`property_subtype`. Fără corespondent = documentul nu se poate genera. */
export const PROPERTYBOOK_TYPES: Record<string, { type: string; subtype: string }> = {
  apartment: { type: "residential", subtype: "appartment" },
  studio: { type: "residential", subtype: "appartment" },
  penthouse: { type: "residential", subtype: "appartment" },
  duplex: { type: "residential", subtype: "appartment" },
  house: { type: "residential", subtype: "house" },
  villa: { type: "residential", subtype: "house" },
  commercial: { type: "commercial", subtype: "commerce" },
  office: { type: "commercial", subtype: "office" },
  industrial: { type: "commercial", subtype: "storage" },
  garage: { type: "commercial", subtype: "storage" },
  land: { type: "land", subtype: "residential" },
};

export type PropertyBookAgency = { id: string; name: string | null; address: string | null; email: string | null; phone: string | null; logo: string | null };
export type PropertyBookBroker = { id: string; name: string | null; phone: string | null; email: string | null; agency: string; photo: string | null };

export type PropertyBookProperty = {
  id: string; reference: string | null; created_at: string | null; property_type: string;
  transaction_kind: string | null; for_sale: boolean | null; for_rent: boolean | null;
  price: number | null; sale_price: number | null; rent_price: number | null;
  currency: string | null; sale_currency: string | null; rent_currency: string | null;
  county: string | null; city: string | null; district: string | null;
  title: string | null; description: string | null;
  surface: number | null; usable_surface: number | null; built_surface: number | null; land_surface: number | null;
  rooms: number | null; bathrooms: number | null; kitchens: number | null; balconies: number | null;
  layout: string | null; floor: number | null; building_floors: number | null;
  build_year: number | null; building_structure: string | null;
  furnishing: string | null; heating: string | null; heating_systems: string[] | null;
  parking: string | null; parking_spaces: number | null; garages: number | null;
  utilities: string[] | null; features: string[] | null; cooling_systems: string[] | null;
  building_amenities: string[] | null; misc_features: string[] | null;
  windows: string[] | null; floor_finishes: string[] | null;
  commission: string | null; is_exclusive: boolean | null;
};

export type PropertyBookListingInput = {
  property: PropertyBookProperty;
  /** Adresa publică: strada și numărul doar la locație precisă. */
  location: { street: string | null; street_number: string | null; coords: { lat: number; lng: number } | null };
  /** URL-uri publice HTTPS (cu watermark, ca la celelalte portaluri), coperta prima. */
  images: string[];
  /** Pagina publică a ofertei. */
  url: string | null;
  agencyId: string;
  brokerId: string | null;
};
export type PropertyBookListingResult = { xml: string[]; ids: string[]; warnings: string[] };

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const el = (tag: string, value: string | number | null | undefined) =>
  value === null || value === undefined || value === "" ? "" : `<${tag}>${typeof value === "number" ? value : xmlEscape(value)}</${tag}>`;
const cdata = (tag: string, value: string | null | undefined) => {
  // eslint-disable-next-line no-control-regex
  const text = (value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "").trim();
  return text ? `<${tag}><![CDATA[${text.replace(/]]>/g, "]]]]><![CDATA[>")}]]></${tag}>` : "";
};
const group = (tag: string, inner: string) => (inner ? `<${tag}>${inner}</${tag}>` : "");
const positive = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null);
const count = (v: number | null | undefined) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi;
// Internațional (+40…/0040…) sau național românesc (02x/03x/07x, 10 cifre), cu separatori.
const PHONE = /(?:\+|\b00)[\s().-]*\d(?:[\s().-]*\d){7,13}|\b0[237](?:[\s().-]*\d){8}(?!\d)/g;
const CONTACT_LABEL = /(?:\b(?:tel(?:efon)?|mobil|phone|whatsapp|e-?mail|contact)\b\s*[:.]?\s*)+(?=\u0000)/gi;

/** Scoate telefoanele și adresele de email din text (cerința portalului). */
export function stripContacts(text: string): string {
  return text
    .replace(EMAIL, "\u0000")
    .replace(PHONE, "\u0000")
    .replace(CONTACT_LABEL, "")
    .replace(/\u0000/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([,.;:!?])/g, "$1")
    .replace(/[,;:]+([.!?])/g, "$1")
    .replace(/,{2,}/g, ",")
    .replace(/^[\s,;:.]+/, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Descrierea ca text simplu, fără HTML, telefoane sau emailuri. */
export function propertybookDescription(raw: string | null | undefined): string {
  const text = (raw ?? "")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/\r\n?/g, "\n");
  return stripContacts(text);
}

/** `YYYY-MM-DD` în ora României. */
export const propertybookDay = (iso: string | null | undefined): string | null => kyeroDate(iso)?.slice(0, 10) ?? null;

/**
 * Flag 1/0 dintr-un grup de bife: 1 dacă e bifat, 0 dacă grupul are alte valori
 * completate, omis când grupul e gol (necunoscut, nu „nu”).
 */
function flag(tag: string, values: (string | null | undefined)[], test: RegExp): string {
  const filled = values.filter((v): v is string => Boolean(v && v.trim())).map(fold);
  if (!filled.length) return "";
  return el(tag, filled.some((v) => test.test(v)) ? 1 : 0);
}

function heating(p: PropertyBookProperty): string | null {
  const values = [p.heating, ...(p.heating_systems ?? [])].filter((v): v is string => Boolean(v)).map(fold);
  if (values.some((v) => /centrala proprie|centrala pe lemne|soba|convector|pompa de caldura/.test(v))) return "individual";
  if (values.some((v) => /termoficare|centrala imobil/.test(v))) return "shared";
  return null;
}

function furnished(value: string | null): string | null {
  const v = fold(value ?? "");
  if (!v) return null;
  if (/^(complet|lux|modern)$/.test(v)) return "full";
  if (v === "partial") return "partial";
  if (v === "nemobilat") return "no";
  return null;
}

function parking(p: PropertyBookProperty): { parking: number | null; garage: number | null } {
  const text = fold(p.parking ?? "");
  const spaces = count(p.parking_spaces), garages = count(p.garages);
  const none = text === "fara";
  return {
    parking: (spaces ?? 0) > 0 || (text && !none && text !== "garaj") ? 1 : none || spaces === 0 ? 0 : null,
    garage: (garages ?? 0) > 0 || text === "garaj" ? 1 : none || garages === 0 ? 0 : null,
  };
}

const CURRENCIES = new Set(["EUR", "RON"]);

/** O ofertă → unul sau două `<listing>` (vânzare `{id}-V` + închiriere `{id}-I` când are ambele). */
export function propertybookListings(input: PropertyBookListingInput): PropertyBookListingResult {
  const p = input.property;
  const label = p.reference ?? p.id;
  const kind = PROPERTYBOOK_TYPES[fold(p.property_type ?? "")];
  if (!kind) return { xml: [], ids: [], warnings: [`${label}: tipul „${p.property_type}” nu are corespondent PropertyBook.`] };

  const isRent = p.transaction_kind === "rent";
  const forSale = p.for_sale ?? !isRent;
  const forRent = p.for_rent ?? isRent;
  const legs: Array<{ kind: "sale" | "rent"; price: number | null; currency: string | null }> = [];
  if (forSale) legs.push({ kind: "sale", price: positive(p.sale_price ?? (isRent ? null : p.price)), currency: p.sale_currency ?? p.currency });
  if (forRent) legs.push({ kind: "rent", price: positive(p.rent_price ?? (isRent ? p.price : null)), currency: p.rent_currency ?? p.currency });
  const dual = legs.length === 2;

  const isLand = kind.type === "land";
  const area = isLand ? positive(p.land_surface ?? p.surface) : positive(p.usable_surface ?? p.surface ?? p.built_surface);
  const utilities = p.utilities ?? [];
  const cooling = [...(p.cooling_systems ?? []), ...(p.features ?? [])];
  const security = [...(p.building_amenities ?? []), ...(p.misc_features ?? [])];
  const park = parking(p);
  const commission = p.commission?.trim() || null;
  const c = input.location.coords;

  const out: PropertyBookListingResult = { xml: [], ids: [], warnings: [] };
  for (const leg of legs) {
    const id = dual ? `${p.id}-${leg.kind === "sale" ? "V" : "I"}` : p.id;
    const currency = (leg.currency ?? "").toUpperCase();
    if (!leg.price) { out.warnings.push(`${label} (${leg.kind === "sale" ? "vânzare" : "închiriere"}): lipsește prețul.`); continue; }
    if (!CURRENCIES.has(currency)) { out.warnings.push(`${label}: moneda „${leg.currency ?? ""}” nu este acceptată (EUR/RON).`); continue; }
    const parts = [
      el("id", id),
      el("date_added", propertybookDay(p.created_at)),
      el("property_type", kind.type),
      el("property_subtype", kind.subtype),
      el("listing_type", leg.kind),
      el("agency", input.agencyId),
      el("broker", input.brokerId),
      c ? `<geo_location>${el("lat", c.lat)}${el("lon", c.lng)}</geo_location>` : "",
      group("address", [
        el("county", p.county?.trim()), el("city", p.city?.trim()), el("neighbourhood", p.district?.trim()),
        el("street", input.location.street?.trim()), el("street_number", input.location.street_number?.trim()),
      ].join("")),
      `<price>${el("price", leg.price)}${el("currency", currency)}${el("price_type", "full")}${currency === "EUR" ? el("price_eur", leg.price) : ""}${leg.kind === "rent" ? el("rent_period", "month") : ""}</price>`,
      el("commission", commission),
      p.is_exclusive === true ? el("exclusivity", 1) : "",
      el("area", area),
      isLand ? "" : el("land_area", positive(p.land_surface)),
      cdata("title", p.title),
      cdata("description", propertybookDescription(p.description)),
      group("images", input.images.map((u) => el("image", u)).join("")),
      el("url", input.url),
      ...(isLand ? [] : [
        el("rooms", positive(p.rooms)),
        el("bathrooms", positive(p.bathrooms)),
        el("kitchens", positive(p.kitchens)),
        el("balconies", positive(p.balconies)),
        kind.subtype === "appartment" ? el("appartment_type", p.layout?.trim()) : "",
        el("floor", count(p.floor)),
        el("building_floors", positive(p.building_floors)),
        flag("air_conditionning", cooling, /aer conditionat/),
        flag("internet", utilities, /internet|fibra optica/),
        flag("television", utilities, /catv|televiziune/),
        flag("security", security, /supraveghere|paza|alarma/),
        flag("phone", utilities, /^telefon/),
      ]),
      flag("wather", utilities, /^apa\b/),
      flag("gas", utilities, /^gaz/),
      flag("electricity", utilities, /^curent/),
      ...(isLand ? [] : [
        flag("termopan", p.windows ?? [], /termopan/),
        flag("wood_floors", p.floor_finishes ?? [], /parchet|dusumea/),
        el("heatting_system", heating(p)),
        el("furnished", furnished(p.furnishing)),
        el("parking", park.parking),
        el("garage", park.garage),
        el("build_year", positive(p.build_year)),
        el("build_materials", p.building_structure?.trim()),
      ]),
    ];
    out.xml.push(`<listing>${parts.join("")}</listing>`);
    out.ids.push(id);
  }
  return out;
}

const agencyXml = (a: PropertyBookAgency) =>
  `<agency>${el("id", a.id)}${el("name", a.name)}${el("address", a.address)}${el("email", a.email)}${el("phone", a.phone)}${el("logo", a.logo)}</agency>`;
const brokerXml = (b: PropertyBookBroker) =>
  `<broker>${el("id", b.id)}${el("name", b.name)}${el("phone", b.phone)}${el("email", b.email)}${el("agency", b.agency)}${el("photo", b.photo)}</broker>`;

/** Documentul complet. Fără agenție (perioada de grație) = feed gol, bine format. */
export function propertybookDocument(input: { generatedAt: Date | string; agency: PropertyBookAgency | null; brokers: PropertyBookBroker[]; listings: string[] }): string {
  const date = kyeroDate(typeof input.generatedAt === "string" ? input.generatedAt : input.generatedAt.toISOString());
  const a = input.agency;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<feed>`
    + `<metadata>${el("date", date)}<version>${PROPERTYBOOK_VERSION}</version></metadata>`
    + (a ? group("client", `${el("phone", a.phone)}${el("logo", a.logo)}`) : "")
    + `<agencies>${a ? agencyXml(a) : ""}</agencies>`
    + `<brokers>${input.brokers.map(brokerXml).join("")}</brokers>`
    + `<listings>${input.listings.join("")}</listings>`
    + `</feed>\n`;
}
