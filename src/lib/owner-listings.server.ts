// Citirile și comentariile „Anunțuri particulari”, mereu prin clientul apelantului (RLS decide).
// Folosite de funcțiile paginii web și de operațiile aplicației de telefon: o singură regulă.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { LISTING_COLUMNS, type ListingComment, type ListingRow, type OwnerListing, type OwnerListingsFilters, ownerListingsPageArgs, toOwnerListing } from "./owner-listings";
import { withOwnerListingsTimeout } from "./owner-listings-timeout";
import type { OwnerPlaceTreeRow } from "./owner-places";

type Db = SupabaseClient<Database>;

/** One caller-RLS RPC computes the filtered page, total and today's count. */
export async function loadOwnerListingsPage(db: Db, data: OwnerListingsFilters): Promise<{ items: OwnerListing[]; total: number; newToday: number }> {
  const { data: result, error } = await withOwnerListingsTimeout(
    db.rpc("owner_listings_page", ownerListingsPageArgs(data)).abortSignal(AbortSignal.timeout(14_000)),
  );
  if (error) throw new Error("Anunțurile nu pot fi încărcate acum. Reîncearcă sau șterge filtrele.");
  const page = result as unknown as { items: ListingRow[]; total: number; newToday: number } | null;
  if (!page) throw new Error("Anunțurile nu pot fi încărcate acum.");
  return { total: page.total, newToday: page.newToday, items: page.items.map(toOwnerListing) };
}

/** Județ → Sector/Localitate → Cartier, numărate în SQL din coloanele normalizate folosite la filtrare. */
export async function loadOwnerPlaceTree(db: Db): Promise<OwnerPlaceTreeRow[]> {
  const { data, error } = await withOwnerListingsTimeout(db.rpc("owner_listings_place_tree").abortSignal(AbortSignal.timeout(14_000)));
  if (error) throw new Error("Localizările nu pot fi încărcate acum. Reîncearcă.");
  return (Array.isArray(data) ? data : []) as unknown as OwnerPlaceTreeRow[];
}

/** Detaliul complet al unui anunț de proprietar (toate pozele și descrierea). */
export async function loadOwnerListing(db: Db, id: string): Promise<OwnerListing | null> {
  const { data: row, error } = await db.from("listings").select(LISTING_COLUMNS).eq("id", id).eq("is_owner", true).maybeSingle();
  if (error) throw new Error("Anunțul nu poate fi încărcat acum.");
  return row ? toOwnerListing(row as ListingRow) : null;
}

type CommentRow = { id: string; author_name: string; org_name: string | null; body: string; created_at: string };
const toComment = (row: CommentRow): ListingComment => ({ id: row.id, authorName: row.author_name, orgName: row.org_name, body: row.body, createdAt: row.created_at });

/** Comentariile unui anunț — vizibile tuturor agenților, din orice agenție. */
export async function loadListingComments(db: Db, listingId: string): Promise<ListingComment[]> {
  const { data: rows, error } = await db
    .from("listing_comments")
    .select("id, author_name, org_name, body, created_at")
    .eq("listing_id", listingId)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw new Error("Comentariile nu pot fi încărcate acum.");
  return (rows ?? []).map(toComment);
}

/** Adaugă un comentariu; numele autorului și agenția se preiau din profil, nu din client. */
export async function addListingCommentForUser(db: Db, userId: string, listingId: string, body: string): Promise<ListingComment> {
  const { data: profile } = await db.from("profiles").select("full_name, organization_id").eq("id", userId).maybeSingle();
  let orgName: string | null = null;
  if (profile?.organization_id) {
    const { data: org } = await db.from("organizations").select("name").eq("id", profile.organization_id).maybeSingle();
    orgName = org?.name ?? null;
  }
  const authorName = profile?.full_name?.trim() || "Agent";
  const { data: row, error } = await db
    .from("listing_comments")
    .insert({ listing_id: listingId, author_id: userId, author_name: authorName, org_name: orgName, body })
    .select("id, author_name, org_name, body, created_at")
    .single();
  if (error || !row) throw new Error("Comentariul nu a putut fi salvat. Reîncearcă.");
  return toComment(row);
}
