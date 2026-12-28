// Modulul „Anunțuri particulari”: citește anunțurile importate (hbsync) ca
// utilizatorul conectat. Orice agent sau administrator de agenție activă are acces.
// Citirile și comentariile stau în owner-listings.server.ts, folosite și de aplicația de telefon.
import { buildSearchPlaces, type SearchPlaceOption } from "./search-places";
import type { OwnerPlaceTreeRow } from "./owner-places";
import { withOwnerListingsTimeout } from "./owner-listings-timeout";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { buildListingFacets, type GeographyRow, type ListingFacets } from "./private-listing-geography";
import { LISTING_COMMENT_MAX_LENGTH, privateListingsFiltersSchema, type ListingComment, type OwnerListing } from "./owner-listings";

export { LISTING_COMMENT_MAX_LENGTH, privateListingsFiltersSchema };
export type { ListingComment, OwnerListing };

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
    const { loadOwnerListingsPage } = await import("./owner-listings.server");
    return loadOwnerListingsPage(context.supabase, data);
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
    const { loadOwnerPlaceTree } = await import("./owner-listings.server");
    return loadOwnerPlaceTree(context.supabase);
  });

/** Detaliul complet al unui anunț de proprietar (toate pozele și descrierea). */
export const getOwnerListing = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<OwnerListing | null> => {
    const { loadOwnerListing } = await import("./owner-listings.server");
    return loadOwnerListing(context.supabase, data.id);
  });

/** Comentariile unui anunț — vizibile tuturor agenților, din orice agenție. */
export const getListingComments = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ listingId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<ListingComment[]> => {
    const { loadListingComments } = await import("./owner-listings.server");
    return loadListingComments(context.supabase, data.listingId);
  });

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
    const { addListingCommentForUser } = await import("./owner-listings.server");
    return addListingCommentForUser(context.supabase, (context as { userId: string }).userId, data.listingId, data.body);
  });
