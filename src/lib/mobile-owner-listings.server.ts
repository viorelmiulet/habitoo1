// Operațiile „Anunțuri particulari” ale aplicației de telefon. Fiecare verifică agenția activă, apoi cheamă
// aceeași funcție ca pagina web, prin clientul apelantului (RLS decide ce se vede).
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { DEFAULT_AI_CREDIT_COSTS } from "@/lib/ai/credits/credits";
import { apiError } from "@/lib/api-route";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";
import {
  mobileOwnerFilters,
  mobileOwnerPlaces,
  OwnerFilterProblem,
  toMobileOwnerComment,
  toMobileOwnerDetail,
  toMobileOwnerPage,
  type MobileOwnerFilters,
} from "@/lib/mobile-owner-listings";

type Db = SupabaseClient<Database>;

const filterProblem = (problem: unknown): never => {
  if (problem instanceof OwnerFilterProblem) throw apiError(400, problem.message);
  throw problem;
};

export async function mobileOwnerListingsPage(db: Db, userId: string, input: MobileOwnerFilters) {
  await assertMobileOrgActive(userId);
  let filters;
  try {
    filters = mobileOwnerFilters(input);
  } catch (problem) {
    return filterProblem(problem);
  }
  const { loadOwnerListingsPage } = await import("@/lib/owner-listings.server");
  return toMobileOwnerPage(await loadOwnerListingsPage(db, filters), filters.page ?? 0);
}

export async function mobileOwnerPlaceList(db: Db, userId: string, ask: { q?: string | undefined; parent?: string | undefined }) {
  await assertMobileOrgActive(userId);
  const { loadOwnerPlaceTree } = await import("@/lib/owner-listings.server");
  const rows = await loadOwnerPlaceTree(db);
  try {
    return { places: mobileOwnerPlaces(rows, ask) };
  } catch (problem) {
    return filterProblem(problem);
  }
}

/** „Mesaj de abordare” e pornit pentru agenție și cât costă: comutatorul și costul pe care le folosește site-ul. */
export async function approachState(db: Db, userId: string): Promise<{ approachEnabled: boolean; approachCost: number }> {
  const [profile, costs] = await Promise.all([
    db.from("profiles").select("organization_id").eq("id", userId).maybeSingle(),
    db.from("ai_credit_costs").select("action,credits").eq("action", "text_fast").maybeSingle(),
  ]);
  const org = profile.data?.organization_id ?? null;
  const { isAiFeatureEnabled } = await import("@/lib/ai/features/features.server");
  return {
    approachEnabled: org ? await isAiFeatureEnabled(org, "ai_crm") : false,
    approachCost: costs.data?.credits ?? DEFAULT_AI_CREDIT_COSTS.text_fast,
  };
}

export async function mobileOwnerListing(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  const { loadOwnerListing } = await import("@/lib/owner-listings.server");
  const listing = await loadOwnerListing(db, id);
  if (!listing) throw apiError(404, "Anunțul nu mai există.");
  const { importedPropertyFor } = await import("@/lib/private-listing-import-core.server");
  const [importedPropertyId, approach] = await Promise.all([importedPropertyFor(db, id), approachState(db, userId)]);
  return toMobileOwnerDetail(listing, { importedPropertyId, ...approach });
}

export async function mobileOwnerComments(db: Db, userId: string, listingId: string) {
  await assertMobileOrgActive(userId);
  const { loadListingComments } = await import("@/lib/owner-listings.server");
  return { comments: (await loadListingComments(db, listingId)).map(toMobileOwnerComment) };
}

export async function mobileOwnerAddComment(db: Db, userId: string, listingId: string, body: string) {
  await assertMobileOrgActive(userId);
  const { addListingCommentForUser } = await import("@/lib/owner-listings.server");
  try {
    return toMobileOwnerComment(await addListingCommentForUser(db, userId, listingId, body.trim()));
  } catch {
    throw apiError(400, "Comentariul nu a putut fi salvat. Reîncearcă.");
  }
}

/** Ciorna de abordare, cu regulile și creditele de pe site. Întoarce doar textul: nimic nu se trimite. */
export async function mobileOwnerApproach(db: Db, userId: string, listingId: string) {
  await assertMobileOrgActive(userId);
  const { ownerApproachForUser } = await import("@/lib/prospecting/approach-for-user.server");
  const draft = await ownerApproachForUser(db, userId, listingId, "map");
  if (!draft.ok) throw apiError(400, draft.message);
  return { text: draft.text };
}

/** Importul în portofoliu, prin funcția paginii web. Fără acord nu se citește și nu se scrie nimic. */
export async function mobileOwnerImport(db: Db, userId: string, listingId: string, consent: boolean) {
  const { IMPORT_CONSENT_REQUIRED, IMPORT_LISTING_GONE, importPrivateListingForUser } = await import("@/lib/private-listing-import-core.server");
  if (consent !== true) throw apiError(400, IMPORT_CONSENT_REQUIRED);
  await assertMobileOrgActive(userId);
  try {
    const result = await importPrivateListingForUser(db, userId, listingId, true);
    return { propertyId: result.propertyId, created: result.created, skippedPhotos: result.skipped };
  } catch (problem) {
    const message = problem instanceof Error ? problem.message : "";
    if (message === IMPORT_LISTING_GONE) throw apiError(404, message);
    // Doar mesajele scrise de import ajung la agent; restul rămân în spatele unui text general.
    const known = ["Nu ai acces la o agenție activă.", "Importul nu poate fi verificat acum.", "Proprietatea nu a putut fi importată. Reîncearcă."];
    throw apiError(400, known.includes(message) ? message : "Importul nu a putut fi finalizat. Reîncearcă.");
  }
}
