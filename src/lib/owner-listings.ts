// „Anunțuri particulari”: forma anunțului, filtrele și argumentele citirii. Fără importuri de server:
// aceleași reguli sunt folosite de pagina web (listings.functions.ts) și de aplicația de telefon.
import { z } from "zod";

import { isListPageSize } from "@/lib/list-page-size";
import { ownerPlaceChoiceSchema } from "./owner-places";
import { geographyKey } from "./private-listing-geography";
import { PRIVATE_LISTINGS_PAGE_SIZE, cleanText, daysCutoff, keywordTerms, normalizeRooms, romaniaTodayStart } from "@/lib/private-listings";

export type OwnerListing = {
  id: string;
  source: string;
  title: string | null;
  price: number | null;
  currency: string | null;
  pricePerM2: number | null;
  rooms: number | null;
  surface: number | null;
  floor: string | null;
  city: string | null;
  zone: string | null;
  neighborhood: string | null;
  location: string | null;
  county: string | null;
  propertyType: string | null;
  transactionType: string | null;
  url: string | null;
  description: string | null;
  images: string[];
  scrapedAt: string | null;
  firstSeenAt: string | null;
  phone: string | null;
  yearBuilt: number | null;
};

export type ListingComment = {
  id: string;
  authorName: string;
  orgName: string | null;
  body: string;
  createdAt: string;
};

export const LISTING_COMMENT_MAX_LENGTH = 1000;

export const privateListingsFiltersSchema = z.object({
  places: z.array(ownerPlaceChoiceSchema).max(200).optional(),
  county: z.string().max(100).optional(),
  city: z.string().max(80).optional(),
  zone: z.array(z.string().max(80)).max(30).optional(),
  rooms: z.array(z.number().int()).max(5).optional(),
  q: z.string().max(200).optional(),
  page: z.number().int().min(0).max(1000).optional(),
  pageSize: z.number().int().refine(isListPageSize, "Mărime de pagină invalidă.").optional(),
  sort: z.enum(["newest", "price_asc", "price_desc", "surface_desc"]).optional(),
  source: z.enum(["storia", "imobiliare", "olx", "romimo", "imoradar", "anuntul", "homezz"]).optional(),
  transaction: z.enum(["sale", "rent", "rent_day"]).optional(),
  priceMin: z.number().min(0).max(1e9).optional(),
  priceMax: z.number().min(0).max(1e9).optional(),
  surfaceMin: z.number().min(0).max(1e6).optional(),
  surfaceMax: z.number().min(0).max(1e6).optional(),
  propertyType: z.string().max(80).optional(),
  category: z.enum(["apartamente", "case", "comerciale", "terenuri"]).optional(),
  days: z.number().int().min(0).max(7).optional(),
  externalId: z.string().max(200).optional(),
  floorMin: z.number().int().min(-5).max(100).optional(),
  floorMax: z.number().int().min(-5).max(100).optional(),
  yearMin: z.number().int().min(1800).max(2100).optional(),
  yearMax: z.number().int().min(1800).max(2100).optional(),
  yearUnknown: z.boolean().optional(),
});
export type OwnerListingsFilters = z.infer<typeof privateListingsFiltersSchema>;

/** Argumentele `owner_listings_page` pentru filtrele deja validate. */
export function ownerListingsPageArgs(data: OwnerListingsFilters, now: Date = new Date()) {
  const size = data.pageSize ?? PRIVATE_LISTINGS_PAGE_SIZE;
  const filters = {
    ...data,
    county: geographyKey(data.county), city: geographyKey(data.city),
    zone: [...new Set((data.zone ?? []).map(geographyKey).filter(Boolean))],
    rooms: normalizeRooms(data.rooms), terms: keywordTerms(data.q),
    propertyType: cleanText(data.propertyType), externalId: cleanText(data.externalId),
    ...(data.days !== undefined ? { cutoff: daysCutoff(data.days, now) } : {}),
  };
  return {
    _filters: JSON.parse(JSON.stringify(filters)),
    _offset: (data.page ?? 0) * size, _limit: size, _sort: data.sort ?? "newest",
    _today: romaniaTodayStart(now).toISOString(),
  };
}

export const LISTING_COLUMNS =
  "id, source, title, price, currency, price_per_m2, rooms, surface, floor, city, zone, neighborhood, location, county, property_type, transaction_type, url, description, images, scraped_at, first_seen_at, phone, year_built";

export type ListingRow = {
  id: string;
  source: string;
  title: string | null;
  price: number | string | null;
  currency: string | null;
  price_per_m2: number | string | null;
  rooms: number | null;
  surface: number | string | null;
  floor: string | null;
  city: string | null;
  zone: string | null;
  neighborhood?: string | null;
  location: string | null;
  county: string | null;
  property_type: string | null;
  transaction_type: string | null;
  url: string | null;
  description: string | null;
  images: unknown;
  scraped_at: string | null;
  first_seen_at: string | null;
  phone: string | null;
  year_built?: number | null;
};

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export function toOwnerListing(row: ListingRow): OwnerListing {
  return {
    id: row.id,
    source: row.source,
    title: row.title,
    price: num(row.price),
    currency: row.currency,
    pricePerM2: num(row.price_per_m2),
    rooms: row.rooms,
    surface: num(row.surface),
    floor: row.floor,
    city: row.city,
    zone: row.zone,
    neighborhood: row.neighborhood ?? null,
    location: row.location,
    county: row.county,
    propertyType: row.property_type,
    transactionType: row.transaction_type,
    url: row.url,
    description: row.description,
    images: Array.isArray(row.images) ? row.images.filter((u): u is string => typeof u === "string") : [],
    scrapedAt: row.scraped_at,
    firstSeenAt: row.first_seen_at,
    phone: row.phone,
    yearBuilt: row.year_built ?? null,
  };
}
