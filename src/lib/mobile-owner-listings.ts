// „Anunțuri particulari” pe telefon: reguli pure (testate fără bază de date). Filtrele telefonului devin
// filtrele paginii web, iar anunțul capătă textele pe care le arată site-ul (owner-listing-display.ts).
import { formatListingPlace, listingPriceSuffix, listingShowsPricePerM2, listingTransactionLabel } from "./owner-listing-display";
import { LISTING_COMMENT_MAX_LENGTH, privateListingsFiltersSchema, type ListingComment, type OwnerListing, type OwnerListingsFilters } from "./owner-listings";
import { buildOwnerPlaceTree, indexOwnerPlaces, ownerPlaceChoiceSchema, ownerPlaceToken, searchOwnerPlaces, type OwnerPlaceChoice, type OwnerPlaceNode, type OwnerPlaceTreeRow } from "./owner-places";
import { PRIVATE_LISTINGS_PAGE_SIZE, romaniaTodayStart } from "./private-listings";

/** Sursele filtrului „Sursă”, în ordinea și cu numele de pe site. */
export const OWNER_SOURCES = [
  { value: "storia", label: "Storia" },
  { value: "imobiliare", label: "Imobiliare.ro" },
  { value: "olx", label: "OLX" },
  { value: "romimo", label: "Romimo" },
  { value: "imoradar", label: "Imoradar24" },
  { value: "anuntul", label: "Anuntul.ro" },
  { value: "homezz", label: "Homezz.ro" },
] as const;

export const ownerSourceLabel = (source: string): string => OWNER_SOURCES.find((s) => s.value === source)?.label ?? source;

export const MOBILE_OWNER_PAGE_SIZE = PRIVATE_LISTINGS_PAGE_SIZE;
export const MOBILE_OWNER_COMMENT_MAX = LISTING_COMMENT_MAX_LENGTH;
export const MOBILE_OWNER_PLACES_LIMIT = 60;

export type MobileOwnerFilters = {
  q?: string | undefined;
  transaction?: "sale" | "rent" | "rent_day" | undefined;
  category?: "apartamente" | "case" | "comerciale" | "terenuri" | undefined;
  places?: string[] | undefined;
  rooms?: number[] | undefined;
  priceMin?: number | undefined;
  priceMax?: number | undefined;
  surfaceMin?: number | undefined;
  surfaceMax?: number | undefined;
  floorMin?: number | undefined;
  floorMax?: number | undefined;
  yearMin?: number | undefined;
  yearMax?: number | undefined;
  yearUnknown?: boolean | undefined;
  source?: string | undefined;
  days?: number | undefined;
  sort?: "newest" | "price_asc" | "price_desc" | "surface_desc" | undefined;
  page?: number | undefined;
  externalId?: string | undefined;
};

/** Filtrul nu poate fi aplicat; mesajul ajunge la agent. */
export class OwnerFilterProblem extends Error {}

/** Codul unui loc, primit de la `listMobileOwnerPlaces`, înapoi în alegerea paginii web. */
export function ownerPlaceFromToken(token: string): OwnerPlaceChoice {
  let raw: unknown;
  try {
    raw = JSON.parse(token);
  } catch {
    throw new OwnerFilterProblem("Localizarea aleasă nu mai este valabilă. Alege-o din nou.");
  }
  const parsed = ownerPlaceChoiceSchema.safeParse(raw);
  if (!parsed.success) throw new OwnerFilterProblem("Localizarea aleasă nu mai este valabilă. Alege-o din nou.");
  return parsed.data;
}

/** Filtrele telefonului, trecute prin aceeași validare ca filtrele paginii web. Paginile au mărimea implicită a site-ului. */
export function mobileOwnerFilters(input: MobileOwnerFilters): OwnerListingsFilters {
  if (input.source !== undefined && !OWNER_SOURCES.some((s) => s.value === input.source)) throw new OwnerFilterProblem("Sursa aleasă nu mai este disponibilă.");
  const { places, ...rest } = input;
  const candidate = {
    ...Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined)),
    ...(places?.length ? { places: places.map(ownerPlaceFromToken) } : {}),
  };
  const parsed = privateListingsFiltersSchema.safeParse(candidate);
  if (!parsed.success) throw new OwnerFilterProblem("Filtrele nu sunt valide. Șterge filtrele și încearcă din nou.");
  return parsed.data;
}

const iso = (value: string | null): string | null => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const text = (value: string | null | undefined): string | null => value?.trim() || null;

/** Doar adrese pe care telefonul le poate deschide. */
const web = (value: string | null | undefined): string | null => (value && /^https?:\/\//i.test(value.trim()) ? value.trim() : null);

export function toMobileOwnerSummary(listing: OwnerListing, now: Date = new Date()) {
  const first = iso(listing.firstSeenAt);
  const photos = listing.images.map(web).filter((url): url is string => url !== null);
  return {
    id: listing.id,
    title: text(listing.title) ?? "Anunț fără titlu",
    price: listing.price,
    currency: text(listing.currency) ?? "EUR",
    priceSuffix: listingPriceSuffix(listing.transactionType),
    transactionLabel: listingTransactionLabel(listing.transactionType),
    propertyType: text(listing.propertyType),
    rooms: listing.rooms,
    surface: listing.surface,
    floor: text(listing.floor),
    place: formatListingPlace(listing),
    source: listing.source,
    sourceLabel: ownerSourceLabel(listing.source),
    firstSeenAt: first,
    isNewToday: first !== null && new Date(first).getTime() >= romaniaTodayStart(now).getTime(),
    photoUrl: photos[0] ?? null,
    photoCount: photos.length,
    hasPhone: text(listing.phone) !== null,
  };
}

export function toMobileOwnerDetail(
  listing: OwnerListing,
  extra: { importedPropertyId: string | null; approachEnabled: boolean; approachCost: number },
  now: Date = new Date(),
) {
  return {
    ...toMobileOwnerSummary(listing, now),
    description: text(listing.description),
    images: listing.images.map(web).filter((url): url is string => url !== null),
    pricePerM2: listing.pricePerM2 !== null && listingShowsPricePerM2(listing.transactionType) ? listing.pricePerM2 : null,
    yearBuilt: listing.yearBuilt,
    phone: text(listing.phone),
    originalUrl: web(listing.url),
    ...extra,
  };
}

export function toMobileOwnerPage(page: { items: OwnerListing[]; total: number; newToday: number }, pageIndex: number, now: Date = new Date()) {
  const total = Math.max(0, Number(page.total) || 0);
  return {
    listings: page.items.map((item) => toMobileOwnerSummary(item, now)),
    total,
    newToday: Math.max(0, Number(page.newToday) || 0),
    // O pagină goală oprește derularea chiar dacă totalul spune altceva.
    hasMore: page.items.length > 0 && (pageIndex + 1) * MOBILE_OWNER_PAGE_SIZE < total,
    sources: OWNER_SOURCES.map((s) => ({ ...s })),
  };
}

export function toMobileOwnerComment(comment: ListingComment) {
  return { id: comment.id, authorName: comment.authorName, agencyName: comment.orgName, body: comment.body, createdAt: iso(comment.createdAt) ?? new Date(0).toISOString() };
}

const toPlace = (node: OwnerPlaceNode) => ({ token: node.token, label: node.label, path: node.path, count: node.count, level: node.level, hasChildren: node.children.length > 0 });

/**
 * Un nivel din selectorul ierarhic al site-ului: fără nimic, județele; cu `parent`, ce e sub el; cu `q`, căutarea
 * fără diacritice a site-ului. Numerele sunt cele ale arborelui, deci coincid cu totalul listei pentru aceeași alegere.
 */
export function mobileOwnerPlaces(rows: OwnerPlaceTreeRow[], ask: { q?: string | undefined; parent?: string | undefined }) {
  const tree = buildOwnerPlaceTree(rows);
  const q = ask.q?.trim() ?? "";
  if (q.length >= 2) return searchOwnerPlaces(tree, q, MOBILE_OWNER_PLACES_LIMIT).map(toPlace);
  if (ask.parent) {
    const parent = indexOwnerPlaces(tree).get(ownerPlaceToken(ownerPlaceFromToken(ask.parent)));
    return (parent?.node.children ?? []).map(toPlace);
  }
  return tree.map(toPlace);
}
