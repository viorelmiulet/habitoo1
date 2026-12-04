// Modulul „Anunțuri particulari”: citește anunțurile importate (hbsync) ca
// utilizatorul conectat. Orice agent sau administrator de agenție activă are acces.
import { buildSearchPlaces, type SearchPlaceOption } from "./search-places";
import { ownerPlaceChoiceSchema, type OwnerPlaceTreeRow } from "./owner-places";
import { withOwnerListingsTimeout } from "./owner-listings-timeout";
import { isListPageSize } from "@/lib/list-page-size";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { buildListingFacets, geographyKey, type GeographyRow, type ListingFacets } from "./private-listing-geography";
import {
  PRIVATE_LISTINGS_PAGE_SIZE,
  cleanText,
  daysCutoff,
  keywordTerms,
  normalizeRooms,
  romaniaTodayStart,
} from "@/lib/private-listings";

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

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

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

export const TRANSACTION_FILTERS: Record<"sale" | "rent" | "rent_day", string> = {
  sale: "transaction_type.ilike.%vanz%,transaction_type.ilike.%vânz%,transaction_type.ilike.%sale%",
  rent: "transaction_type.ilike.%inch%,transaction_type.ilike.%închi%,transaction_type.ilike.%Închi%,transaction_type.ilike.%rent%,transaction_type.ilike.%lease%",
  rent_day: "transaction_type.ilike.%pe zi%,description.ilike.%pe zi%",
};

/** One caller-RLS RPC computes the filtered page, total and today's count. */
export const getOwnerListings = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => privateListingsFiltersSchema.parse(input ?? {}))
  .handler(async ({ data, context }): Promise<{ items: OwnerListing[]; total: number; newToday: number }> => {
    const size = data.pageSize ?? PRIVATE_LISTINGS_PAGE_SIZE;
    const filters = {
      ...data,
      county: geographyKey(data.county), city: geographyKey(data.city),
      zone: [...new Set((data.zone ?? []).map(geographyKey).filter(Boolean))],
      rooms: normalizeRooms(data.rooms), terms: keywordTerms(data.q),
      propertyType: cleanText(data.propertyType), externalId: cleanText(data.externalId),
      ...(data.days !== undefined ? { cutoff: daysCutoff(data.days) } : {}),
    };
    const { data: result, error } = await withOwnerListingsTimeout(context.supabase.rpc("owner_listings_page", {
      _filters: JSON.parse(JSON.stringify(filters)),
      _offset: (data.page ?? 0) * size, _limit: size, _sort: data.sort ?? "newest",
      _today: romaniaTodayStart().toISOString(),
    }).abortSignal(AbortSignal.timeout(14_000)));
    if (error) throw new Error("Anunțurile nu pot fi încărcate acum. Reîncearcă sau șterge filtrele.");
    const page = result as unknown as { items: ListingRow[]; total: number; newToday: number } | null;
    if (!page) throw new Error("Anunțurile nu pot fi încărcate acum.");
    return { total: page.total, newToday: page.newToday, items: page.items.map(toOwnerListing) };
  });

/** SQL aggregates every geography/type group; only weighted groups cross the wire. */
export const getOwnerListingFacets = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
    .handler(async ({ context }): Promise<ListingFacets & { places: SearchPlaceOption[] }> => {
    const { data, error } = await withOwnerListingsTimeout(context.supabase.rpc("owner_listings_facets").abortSignal(AbortSignal.timeout(14_000)));
    if (error) throw new Error("Localizările nu pot fi încărcate acum. Reîncearcă.");
    const rows = (data ?? []) as unknown as GeographyRow[];
    return { ...buildListingFacets(rows), places: buildSearchPlaces(rows) };
  });

/** Județ → Sector/Localitate → Cartier, numărate în SQL din coloanele normalizate folosite la filtrare. */
export const getOwnerListingPlaceTree = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<OwnerPlaceTreeRow[]> => {
    const { data, error } = await withOwnerListingsTimeout(context.supabase.rpc("owner_listings_place_tree").abortSignal(AbortSignal.timeout(14_000)));
    if (error) throw new Error("Localizările nu pot fi încărcate acum. Reîncearcă.");
    return (Array.isArray(data) ? data : []) as unknown as OwnerPlaceTreeRow[];
  });

const LISTING_COLUMNS =
  "id, source, title, price, currency, price_per_m2, rooms, surface, floor, city, zone, neighborhood, location, county, property_type, transaction_type, url, description, images, scraped_at, first_seen_at, phone, year_built";

type ListingRow = {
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

function toOwnerListing(row: ListingRow): OwnerListing {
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

/** Detaliul complet al unui anunț de proprietar (toate pozele și descrierea). */
export const getOwnerListing = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<OwnerListing | null> => {
    const { data: row, error } = await context.supabase
      .from("listings")
      .select(LISTING_COLUMNS)
      .eq("id", data.id)
      .eq("is_owner", true)
      .maybeSingle();
    if (error) throw new Error("Anunțul nu poate fi încărcat acum.");
    return row ? toOwnerListing(row as ListingRow) : null;
  });

export type ListingComment = {
  id: string;
  authorName: string;
  orgName: string | null;
  body: string;
  createdAt: string;
};

/** Comentariile unui anunț — vizibile tuturor agenților, din orice agenție. */
export const getListingComments = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ listingId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<ListingComment[]> => {
    const { data: rows, error } = await context.supabase
      .from("listing_comments")
      .select("id, author_name, org_name, body, created_at")
      .eq("listing_id", data.listingId)
      .order("created_at", { ascending: true })
      .limit(200);
    if (error) throw new Error("Comentariile nu pot fi încărcate acum.");
    return (rows ?? []).map((row) => ({
      id: row.id,
      authorName: row.author_name,
      orgName: row.org_name,
      body: row.body,
      createdAt: row.created_at,
    }));
  });

export const LISTING_COMMENT_MAX_LENGTH = 1000;

/** Adaugă un comentariu; numele autorului și agenția se preiau din profil, nu din client. */
export const addListingComment = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        listingId: z.string().uuid(),
        body: z.string().trim().min(1, "Scrie un comentariu.").max(LISTING_COMMENT_MAX_LENGTH),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<ListingComment> => {
    const userId = (context as { userId: string }).userId;
    const { data: profile } = await context.supabase
      .from("profiles")
      .select("full_name, organization_id")
      .eq("id", userId)
      .maybeSingle();
    let orgName: string | null = null;
    if (profile?.organization_id) {
      const { data: org } = await context.supabase
        .from("organizations")
        .select("name")
        .eq("id", profile.organization_id)
        .maybeSingle();
      orgName = org?.name ?? null;
    }
    const authorName = profile?.full_name?.trim() || "Agent";
    const { data: row, error } = await context.supabase
      .from("listing_comments")
      .insert({
        listing_id: data.listingId,
        author_id: userId,
        author_name: authorName,
        org_name: orgName,
        body: data.body,
      })
      .select("id, author_name, org_name, body, created_at")
      .single();
    if (error || !row) throw new Error("Comentariul nu a putut fi salvat. Reîncearcă.");
    return {
      id: row.id,
      authorName: row.author_name,
      orgName: row.org_name,
      body: row.body,
      createdAt: row.created_at,
    };
  });
