// Operațiile Argus ale aplicației de telefon. Fiecare verifică agenția activă, apoi cheamă aceleași funcții ca fila
// „Argus” de pe site (search.server.ts), strict pe agenția apelantului. Cheia și tokenul nu părăsesc serverul.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import { argusClientIpFrom } from "@/lib/argus/client-ip";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";
import { mobileArgusRefusal, mobileArgusSearchInput, toMobileArgusDetail, toMobileArgusPage, type MobileArgusFilters } from "@/lib/mobile-argus";

type Db = SupabaseClient<Database>;

/** Agenția apelantului și clientul de server prin care se citește conexiunea ei (tabelul nu are politici de citire). */
async function scope(db: Db, userId: string) {
  await assertMobileOrgActive(userId);
  const { data: profile } = await db.from("profiles").select("organization_id").eq("id", userId).maybeSingle();
  const org = profile?.organization_id ?? null;
  if (!org) throw apiError(403, "Agenția nu este configurată.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return { org, admin: supabaseAdmin };
}

const ipOf = (request: Request | undefined) => ({ clientIp: request ? argusClientIpFrom((name) => request.headers.get(name)) : null });

async function argus<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (problem) {
    const refusal = mobileArgusRefusal(problem);
    if (refusal) throw apiError(refusal.status, refusal.message);
    throw problem;
  }
}

export async function mobileArgusStatus(db: Db, userId: string) {
  const { org, admin } = await scope(db, userId);
  const { loadArgusConnection } = await import("@/lib/argus/connection.server");
  const { approachState } = await import("@/lib/mobile-owner-listings.server");
  const [row, isAdmin, approach] = await Promise.all([loadArgusConnection(admin, org), db.rpc("is_org_admin"), approachState(db, userId)]);
  return { connected: !!row, canConnect: isAdmin.data === true, ...approach };
}

export async function mobileArgusSearch(db: Db, userId: string, input: MobileArgusFilters, request?: Request) {
  const { org, admin } = await scope(db, userId);
  const filters = mobileArgusSearchInput(input);
  const { searchArgusProperties } = await import("@/lib/argus/search.server");
  return toMobileArgusPage(await argus(() => searchArgusProperties(admin, org, filters, ipOf(request))), filters.page ?? 1);
}

export async function mobileArgusListing(db: Db, userId: string, id: string, request?: Request) {
  const { org, admin } = await scope(db, userId);
  const { getArgusPropertyDetail } = await import("@/lib/argus/search.server");
  const detail = await argus(() => getArgusPropertyDetail(admin, org, id, ipOf(request)));
  if (!detail) throw apiError(404, "Anunțul nu mai este disponibil.");
  return toMobileArgusDetail(detail);
}

/** Telefonul proprietarului: singura operație care îl cere de la Argus, pornită de agent. */
export async function mobileArgusContact(db: Db, userId: string, id: string, request?: Request) {
  const { org, admin } = await scope(db, userId);
  const { getArgusPropertyContact } = await import("@/lib/argus/search.server");
  return argus(() => getArgusPropertyContact(admin, org, id, ipOf(request)));
}

export async function mobileArgusPlaces(db: Db, userId: string, ask: { kind: "counties" | "cities" | "areas"; countyId?: number | undefined; cityId?: number | undefined; q?: string | undefined }, request?: Request) {
  const { org, admin } = await scope(db, userId);
  if (ask.kind === "cities" && ask.countyId === undefined) throw apiError(400, "Alege întâi județul.");
  if (ask.kind === "areas" && ask.cityId === undefined) throw apiError(400, "Alege întâi localitatea.");
  const { listArgusPlaces } = await import("@/lib/argus/search.server");
  const filter = {
    ...(ask.kind === "cities" && ask.countyId !== undefined ? { countyIds: [ask.countyId] } : {}),
    ...(ask.kind === "areas" && ask.cityId !== undefined ? { cityIds: [ask.cityId] } : {}),
    ...(ask.q ? { query: ask.q } : {}),
  };
  const found = await argus(() => listArgusPlaces(admin, org, ask.kind, filter, ipOf(request)));
  return { places: found.options, truncated: found.truncated };
}

export async function mobileArgusPropertyTypes(db: Db, userId: string, request?: Request) {
  const { org, admin } = await scope(db, userId);
  const { argusCall } = await import("@/lib/argus/connection.server");
  const { normalizeArgusPropertyTypes } = await import("@/lib/argus/search.shared");
  const raw = await argus(() => argusCall<unknown>(admin, org, { path: "/tools/taxonomy/properties_types", method: "GET", ...ipOf(request) }));
  return { types: normalizeArgusPropertyTypes(raw) };
}

/** Ciorna de abordare pentru un anunț Argus, cu regulile și creditele de pe site. Întoarce doar textul. */
export async function mobileArgusApproach(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  const { ownerApproachForUser } = await import("@/lib/prospecting/approach-for-user.server");
  const draft = await ownerApproachForUser(db, userId, id, "argus");
  if (!draft.ok) throw apiError(400, draft.message);
  return { text: draft.text };
}
