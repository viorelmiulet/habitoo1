/**
 * Properstar — generator XML pur (fără I/O, fără DB).
 *
 * Properstar este un portal de tip PULL: citește periodic feedul XML al
 * agenției. Aici se construiește EXACT structura documentată de ei, cu o
 * gardă pe câmpurile obligatorii: o ofertă incompletă este exclusă, niciodată
 * trimisă cu noduri obligatorii goale.
 *
 * Textul liber rămâne în română (Language="ro"): Properstar traduce la ei,
 * deci nu generăm versiuni în alte limbi. Structura rămâne multi-limbă.
 */
import type { Database } from "@/integrations/supabase/types";
import { publicLocation } from "@/lib/geo";
import { feedImageUrl, offerUrl, isImageFeedEligible } from "@/lib/site-feed/mapper";

type PropertyRow = Database["public"]["Tables"]["properties"]["Row"];
type PropertyImageRow = Database["public"]["Tables"]["property_images"]["Row"];

export const PROPERSTAR_COUNTRY = "RO";
export const PROPERSTAR_LANGUAGE = "ro";
/** Câte zile rămâne o ofertă retrasă/vândută în feed cu Status=Deleted. */
export const PROPERSTAR_DELETED_DAYS = 7;
/** Plafon de siguranță pentru un răspuns de feed. */
export const PROPERSTAR_MAX_ADVERTS = 2000;

export type ProperstarStatus = "Active" | "Deleted";
export type ProperstarAdvertType = "Sale" | "Rent";

/** Tipurile Properstar folosite în SubType. */
const SUBTYPE_MAP: Record<string, string> = {
  apartment: "Apartment",
  apartament: "Apartment",
  duplex: "Apartment",
  penthouse: "Apartment",
  studio: "Studio",
  garsoniera: "Studio",
  garsonieră: "Studio",
  house: "House",
  casa: "House",
  casă: "House",
  villa: "Villa",
  vila: "Villa",
  vilă: "Villa",
  land: "Land",
  teren: "Land",
  commercial: "Commercial",
  spatiu_comercial: "Commercial",
  "spațiu comercial": "Commercial",
  retail: "Commercial",
  hala: "Commercial",
  industrial: "Commercial",
  office: "Office",
  birou: "Office",
  birouri: "Office",
  parking: "Parking",
  garaj: "Parking",
  building: "Building",
};

export function properstarSubType(propertyType: string | null | undefined): string | null {
  if (!propertyType) return null;
  return SUBTYPE_MAP[propertyType.trim().toLowerCase()] ?? null;
}

export function properstarAdvertType(
  kind: string | null | undefined,
): ProperstarAdvertType | null {
  if (kind === "sale") return "Sale";
  if (kind === "rent") return "Rent";
  return null;
}

/** Telefon în format internațional +40…, sau null dacă nu e un număr valid. */
export function properstarPhone(value: string | null | undefined): string | null {
  const digits = (value ?? "").replace(/[^\d]/g, "");
  if (!digits) return null;
  let local = digits;
  if (local.startsWith("0040")) local = local.slice(4);
  else if (local.startsWith("40") && local.length >= 11) local = local.slice(2);
  if (local.startsWith("0")) local = local.slice(1);
  return /^\d{9}$/.test(local) ? `+40${local}` : null;
}

const ALLOWED_TAGS = new Set(["ul", "ol", "li", "b", "strong", "i", "em", "p", "br"]);

/** Păstrează doar formatarea acceptată de Properstar; restul HTML-ului dispare. */
export function sanitizeProperstarHtml(input: string): string {
  return input
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\/?([a-zA-Z0-9]+)(\s[^>]*)?>/g, (match, rawTag: string) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) return "";
      return match.startsWith("</") ? `</${tag}>` : tag === "br" ? "<br/>" : `<${tag}>`;
    })
    .replace(/\]\]>/g, "]]&gt;")
    .trim();
}

/** Formatare inline: **bold**, *italic*; asteriscurile rămase singure dispar. */
function properstarInline(text: string): string {
  let out = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
  // Asteriscuri rămase singure: izolate între spații sau la capetele de rând.
  // Textul cu * între caractere (de exemplu 5*4) rămâne neatins.
  out = out.replace(/(^|\s)\*(?=\s|$)/gm, "$1");
  out = out.replace(/\*$/gm, "");
  out = out.replace(/^\*/gm, "");
  return out.trim();
}

/**
 * Text simplu → HTML permis: rândurile consecutive formează un paragraf
 * `<p>` cu `<br/>` între ele, rândul gol separă paragrafele, iar rândurile
 * care încep cu `* ` sau `- ` formează o listă `<ul><li>`.
 */
export function plainTextToProperstarHtml(input: string): string {
  const lines = input.replace(/\r\n?/g, "\n").split("\n");
  const blocks: string[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    const content = paragraph.map(properstarInline).filter(Boolean).join("<br/>");
    paragraph = [];
    if (content) blocks.push(`<p>${content}</p>`);
  };
  const flushList = () => {
    if (!list.length) return;
    const items = list.map(properstarInline).filter(Boolean);
    list = [];
    if (items.length) blocks.push(`<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`);
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const listItem = /^[*-] (.+)$/.exec(line);
    if (listItem) {
      flushParagraph();
      list.push(listItem[1]);
    } else if (!line) {
      flushParagraph();
      flushList();
    } else {
      flushList();
      paragraph.push(line);
    }
  }
  flushParagraph();
  flushList();
  return blocks.join("");
}

const HAS_ALLOWED_TAG_RE = /<(\/?)(ul|ol|li|b|strong|i|em|p|br)\b/i;

/**
 * Descrierea pentru feed: textul simplu (cu asteriscuri tip markdown) devine
 * HTML-ul permis; descrierile care conțin deja etichete HTML permise rămân
 * neatinse, ca până acum. Nimic nu se modifică în CRM, doar în feed.
 */
export function properstarDescriptionHtml(input: string): string {
  if (!input) return "";
  if (HAS_ALLOWED_TAG_RE.test(input)) return input;
  return plainTextToProperstarHtml(input);
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function cdata(value: string): string {
  // `]]>` a fost deja neutralizat în sanitizeProperstarHtml.
  return `<![CDATA[${value.replace(/\]\]>/g, "]]&gt;")}]]>`;
}

/** Sufixul de cache-busting cerut de Properstar: ?date=zz/ll/aaaa. */
export function properstarPhotoDateSuffix(updatedAt: string | null | undefined): string {
  const date = updatedAt ? new Date(updatedAt) : null;
  const valid = date && !Number.isNaN(date.getTime()) ? date : new Date(0);
  const dd = String(valid.getUTCDate()).padStart(2, "0");
  const mm = String(valid.getUTCMonth() + 1).padStart(2, "0");
  return `?date=${dd}/${mm}/${valid.getUTCFullYear()}`;
}

/** Lungimea maximă documentată pentru identificatorii Properstar (OfficeId, AgentId). */
export const PROPERSTAR_ID_MAX_LENGTH = 20;
const PROPERSTAR_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

/** Amprentă scurtă, stabilă și deterministă (FNV-1a în base36). */
function shortFingerprint(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

/**
 * Identificator conform cu limita Properstar: maximum 20 de caractere ASCII
 * (litere, cifre, `_`, `-`). Un UUID (36 de caractere) este scurtat la prefix +
 * primele cifre hexazecimale, deci rămâne STABIL pentru totdeauna pentru
 * aceeași agenție/agent și unic între ele. Properstar leagă contul agenției de
 * acest identificator, așa că nu poate fi recalculat altfel mai târziu.
 */
export function properstarEntityId(prefix: string, value: string): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";
  const safePrefix = prefix.replace(/[^A-Za-z0-9]/g, "").slice(0, 4) || "id";
  const hex = raw.replace(/-/g, "");
  if (/^[0-9a-fA-F]{32}$/.test(hex)) {
    // UUID: primele cifre hexazecimale sunt deja unice pentru orice agenție reală.
    return `${safePrefix}${hex.slice(0, PROPERSTAR_ID_MAX_LENGTH - safePrefix.length)}`;
  }
  if (PROPERSTAR_ID_PATTERN.test(raw) && raw.length <= PROPERSTAR_ID_MAX_LENGTH) return raw;
  const cleaned = raw.replace(/[^A-Za-z0-9_-]/g, "");
  const fingerprint = shortFingerprint(raw);
  const room = PROPERSTAR_ID_MAX_LENGTH - safePrefix.length - fingerprint.length - 1;
  return `${safePrefix}${cleaned.slice(0, Math.max(room, 0))}-${fingerprint}`;
}

/**
 * Fotografia agentului: doar o adresă publică https. O cale de stocare internă
 * nu se trimite NICIODATĂ — elementul lipsește cu totul în acest caz.
 */
export function properstarPublicPhoto(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  return /^https:\/\//i.test(raw) ? raw : null;
}

/** Dată ISO 8601 în UTC, exact ca în documentație: aaaa-ll-zzTHH:MM:SSZ. */
export function properstarIsoDate(value: string | null | undefined): string | null {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return `${date.toISOString().slice(0, 19)}Z`;
}

export type ProperstarOffice = {
  officeId: string;
  officeName: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  address: string | null;
  postalCode: string | null;
  city: string | null;
  logo: string | null;
};

export type ProperstarAgent = {
  agentId: string;
  /** Numele complet (obligatoriu în specificația 2025). Lipsă → se compune din prenume + nume. */
  fullName?: string | null;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  mobilePhone: string | null;
  landPhone: string | null;
  photo: string | null;
};

export type ProperstarMapOptions = {
  /** Origin absolut HTTPS pentru URL-urile de imagine. */
  baseUrl: string;
  /** Origin absolut al site-ului public, pentru OriginalUrl. */
  publicSiteUrl: string;
  images?: PropertyImageRow[];
  /** Amprenta watermark-ului agenției; lipsă = adresă fără amprentă. */
  watermark?: string | null;
  office: ProperstarOffice;
  agent: ProperstarAgent | null;
  status: ProperstarStatus;
};

export type ProperstarAdvert = {
  advertId: string;
  reference: string | null;
  originalUrl: string;
  advertType: ProperstarAdvertType;
  subType: string;
  publicationDate: string;
  rooms: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  livingArea: number | null;
  landArea: number | null;
  title: string | null;
  description: string;
  englishDescription?: string | null;
  photos: string[];
  price: number | null;
  priceCurrency: string;
  showPrice: boolean;
  address: string | null;
  postalCode: string;
  city: string;
  state: string | null;
  country: string;
  showAddress: boolean;
  /** Doar la chirii: Habitoo nu are câmp de perioadă, deci mereu `Monthly`. */
  rentalPeriod: ProperstarRentalPeriod | null;
  latitude: number | null;
  longitude: number | null;
  floor: number | null;
  constructionYear: number | null;
  amenities: string[];
  videos: string[];
  virtualTours: string[];
  status: ProperstarStatus;
  office: ProperstarOffice;
  agent: ProperstarAgent;
};

export type ProperstarRentalPeriod = "Daily" | "Weekly" | "Fortnightly" | "Monthly";

/** AdvertId: maximum 50 de caractere, doar litere ASCII, cifre, `_` și `-`. */
export const PROPERSTAR_ADVERT_ID_PATTERN = /^[A-Za-z0-9_-]{1,50}$/;

/** Numele complet al agentului, din câmpul dedicat sau din prenume + nume. */
export function properstarAgentFullName(agent: ProperstarAgent | null): string | null {
  if (!agent) return null;
  const full = (agent.fullName ?? "").trim();
  if (full) return full;
  const joined = [agent.firstName, agent.lastName]
    .map((v) => (v ?? "").trim())
    .filter(Boolean)
    .join(" ");
  return joined || null;
}

/** Mesajul din raport când lipsește codul poștal și la ofertă, și la agenție. */
export const PROPERSTAR_MISSING_POSTAL =
  "Cod poștal (completează codul poștal al agenției, folosit ca rezervă în feed)";
/** Mențiunea din raport când feedul a folosit codul agenției. */
export const PROPERSTAR_AGENCY_POSTAL_USED = "cod poștal al agenției folosit";

export type ProperstarMapResult =
  | {
      ok: true;
      advert: ProperstarAdvert;
      /** Oferta nu are cod poștal propriu: în feed a plecat codul agenției. */
      agencyPostalCodeUsed: boolean;
    }
  | { ok: false; missing: string[] };

function amenitiesOf(p: PropertyRow): string[] {
  const all = [
    ...(p.features ?? []),
    ...(p.building_amenities ?? []),
    ...(p.additional_spaces ?? []),
  ];
  return Array.from(new Set(all.map((a) => a.trim()).filter(Boolean)));
}

/**
 * Mapează o proprietate la un Advert Properstar.
 * Fără câmpurile obligatorii, oferta NU intră în feed: se întorc numele
 * câmpurilor lipsă, ca să apară în raportul „De completat pentru Properstar".
 */
export function mapPropertyToProperstar(
  p: PropertyRow,
  options: ProperstarMapOptions,
): ProperstarMapResult {
  const missing: string[] = [];

  const advertId = (p.reference ?? "").trim() || p.id;
  if (!advertId) missing.push("Identificator ofertă (AdvertId)");
  else if (!PROPERSTAR_ADVERT_ID_PATTERN.test(advertId))
    missing.push(
      `Referință invalidă pentru Properstar („${advertId}”): maximum 50 de caractere, doar litere fără diacritice, cifre, _ și -`,
    );

  const advertType = properstarAdvertType(p.transaction_kind);
  if (!advertType) missing.push("Tip tranzacție (vânzare sau închiriere)");

  const subType = properstarSubType(p.property_type);
  if (!subType) missing.push("Tip proprietate acceptat de Properstar");

  const description = sanitizeProperstarHtml(
    properstarDescriptionHtml((p.description ?? "").trim()),
  );
  if (!description) missing.push("Descriere");

  // Rezervă doar în feed: fără cod propriu, oferta folosește codul agenției.
  // Fișa ofertei nu se modifică. Fără niciunul dintre ele, oferta rămâne exclusă.
  const ownPostalCode = (p.postal_code ?? "").trim();
  const agencyPostalCode = (options.office.postalCode ?? "").trim();
  const postalCode = ownPostalCode || agencyPostalCode;
  const agencyPostalCodeUsed = !ownPostalCode && Boolean(agencyPostalCode);
  if (!postalCode) missing.push(PROPERSTAR_MISSING_POSTAL);

  const city = (p.city ?? "").trim();
  if (!city) missing.push("Localitate");

  const priceCurrency = (p.currency ?? "").trim().toUpperCase();
  if (!priceCurrency) missing.push("Moneda prețului");

  if (!options.office.officeId) missing.push("Identificator birou agenție");
  if (!options.office.officeName?.trim()) missing.push("Nume birou agenție");
  const agent = options.agent;
  if (!agent?.agentId) missing.push("Agent responsabil");
  if (!agent?.email?.trim()) missing.push("Email agent responsabil");
  const agentFullName = properstarAgentFullName(agent);
  if (agent?.agentId && !agentFullName) missing.push("Nume complet agent responsabil");

  if (missing.length) return { ok: false, missing };

  const images = (options.images ?? [])
    .filter(isImageFeedEligible)
    .sort((a, b) =>
      a.is_primary === b.is_primary ? (a.position ?? 0) - (b.position ?? 0) : a.is_primary ? -1 : 1,
    );
  const photos = images.map(
    (img) =>
      `${feedImageUrl(options.baseUrl, img.id, options.watermark)}.jpg${properstarPhotoDateSuffix(img.updated_at)}`,
  );

  const location = publicLocation(p);
  const coords = location.coords;

  // Adresa exactă apare doar dacă agenția a permis afișarea locației precise.
  const showAddress = location.precise;
  const streetAddress = [location.street, location.street_number].filter(Boolean).join(" ").trim();
  const address = showAddress ? (location.address ?? streetAddress) || null : null;

  const price =
    typeof p.price === "number" && p.price > 0
      ? p.price
      : advertType === "Rent" && typeof p.rent_price === "number" && p.rent_price > 0
        ? p.rent_price
        : typeof p.sale_price === "number" && p.sale_price > 0
          ? p.sale_price
          : null;

  return {
    ok: true,
    agencyPostalCodeUsed,
    advert: {
      advertId,
      reference: p.reference?.trim() || null,
      originalUrl: offerUrl(options.publicSiteUrl, p.id, (p as { public_slug?: string | null }).public_slug),
      advertType: advertType as ProperstarAdvertType,
      subType: subType as string,
      publicationDate: properstarIsoDate(p.published_at ?? p.created_at) ?? "",
      rooms: p.rooms ?? null,
      bedrooms: p.bedrooms ?? null,
      bathrooms: p.bathrooms ?? null,
      livingArea: p.usable_surface ?? p.built_surface ?? p.surface ?? null,
      landArea: p.land_surface ?? null,
      title: (p.title ?? "").trim() || null,
      description,
      photos,
      price,
      priceCurrency,
      showPrice: price !== null,
      address,
      postalCode,
      city,
      state: p.county?.trim() || null,
      country: PROPERSTAR_COUNTRY,
      showAddress,
      rentalPeriod: advertType === "Rent" ? "Monthly" : null,
      latitude: coords?.lat ?? null,
      longitude: coords?.lng ?? null,
      floor: p.floor ?? null,
      constructionYear: p.build_year ?? null,
      amenities: amenitiesOf(p),
      videos: [],
      virtualTours: [],
      status: options.status,
      // Identificatorii respectă limita de 20 de caractere a Properstar, iar
      // fotografia agentului pleacă doar ca adresă publică https.
      office: {
        ...options.office,
        officeId: properstarEntityId("hb", options.office.officeId),
        logo: properstarPublicPhoto(options.office.logo),
      },
      agent: {
        ...(agent as ProperstarAgent),
        agentId: properstarEntityId("ag", (agent as ProperstarAgent).agentId),
        fullName: agentFullName,
        photo: properstarPublicPhoto((agent as ProperstarAgent).photo),
      },
    },
  };
}

function node(name: string, value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  return `<${name}>${xmlEscape(String(value))}</${name}>`;
}

function boolNode(name: string, value: boolean): string {
  return `<${name}>${value ? "true" : "false"}</${name}>`;
}

function contactBlock(advert: ProperstarAdvert): string {
  const o = advert.office;
  const a = advert.agent;
  return [
    "<Contact>",
    node("OfficeId", o.officeId),
    node("OfficeName", o.officeName),
    node("Email", o.email),
    node("OfficePhone", properstarPhone(o.phone)),
    node("Website", o.website),
    node("Address", o.address),
    node("PostalCode", o.postalCode),
    node("City", o.city),
    node("Country", PROPERSTAR_COUNTRY),
    node("Logo", o.logo),
    node("AgentId", a.agentId),
    node("FullName", properstarAgentFullName(a)),
    node("FirstName", a.firstName),
    node("LastName", a.lastName),
    node("AgentEmail", a.email),
    node("MobilePhone", properstarPhone(a.mobilePhone)),
    node("AgentLandPhone", properstarPhone(a.landPhone)),
    node("Photo", a.photo),
    "</Contact>",
  ]
    .filter(Boolean)
    .join("");
}

function listBlock(wrapper: string, item: string, values: string[]): string {
  if (!values.length) return "";
  return `<${wrapper}>${values.map((v) => node(item, v)).join("")}</${wrapper}>`;
}

export function advertToXml(advert: ProperstarAdvert): string {
  const titles = advert.title
    ? `<Titles><Title Language="${PROPERSTAR_LANGUAGE}">${cdata(advert.title)}</Title></Titles>`
    : "";
  const descriptions = `<Descriptions><Description Language="${PROPERSTAR_LANGUAGE}">${cdata(
    advert.description,
  )}</Description>${advert.englishDescription ? `<Description Language="en">${cdata(sanitizeProperstarHtml(properstarDescriptionHtml(advert.englishDescription)))}</Description>` : ""}</Descriptions>`;
  const geo =
    advert.latitude !== null && advert.longitude !== null
      ? `<Geolocation>${node("Latitude", advert.latitude)}${node("Longitude", advert.longitude)}</Geolocation>`
      : "";

  return [
    "<Advert>",
    node("AdvertId", advert.advertId),
    node("Reference", advert.reference),
    node("OriginalUrl", advert.originalUrl),
    node("AdvertType", advert.advertType),
    node("SubType", advert.subType),
    node("PublicationDate", advert.publicationDate),
    node("Rooms", advert.rooms),
    node("Bedrooms", advert.bedrooms),
    node("Bathrooms", advert.bathrooms),
    node("LivingArea", advert.livingArea),
    node("LandArea", advert.landArea),
    titles,
    descriptions,
    listBlock("Photos", "Photo", advert.photos),
    node("Price", advert.price),
    node("PriceCurrency", advert.priceCurrency),
    node("PricePeriod", advert.rentalPeriod),
    node("RentalPeriod", advert.rentalPeriod),
    boolNode("ShowPrice", advert.showPrice),
    node("Address", advert.address),
    node("PostalCode", advert.postalCode),
    node("City", advert.city),
    node("State", advert.state),
    node("Country", advert.country),
    boolNode("ShowAddress", advert.showAddress),
    boolNode("HideAddress", !advert.showAddress),
    geo,
    node("Floor", advert.floor),
    node("ConstructionYear", advert.constructionYear),
    listBlock("Amenities", "Amenity", advert.amenities),
    listBlock("Videos", "Video", advert.videos),
    listBlock("VirtualTours", "VirtualTour", advert.virtualTours),
    node("Status", advert.status),
    contactBlock(advert),
    "</Advert>",
  ]
    .filter(Boolean)
    .join("");
}

export function buildProperstarXml(adverts: ProperstarAdvert[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Adverts>${adverts
    .map(advertToXml)
    .join("")}</Adverts>`;
}

/**
 * Oferta retrasă sau vândută/închiriată rămâne 7 zile în feed cu
 * Status=Deleted, ca Properstar să o scoată la ei, apoi dispare complet.
 */
export function properstarStatusFor(input: {
  withdrawn: boolean;
  referenceDate: string | null;
  now: Date;
}): ProperstarStatus | "omit" {
  if (!input.withdrawn) return "Active";
  const ref = input.referenceDate ? new Date(input.referenceDate) : null;
  if (!ref || Number.isNaN(ref.getTime())) return "omit";
  const ageMs = input.now.getTime() - ref.getTime();
  return ageMs <= PROPERSTAR_DELETED_DAYS * 24 * 60 * 60 * 1000 ? "Deleted" : "omit";
}
