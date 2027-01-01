import { hydratePropertyPortalTexts } from "@/lib/property-portal-texts.server";
import { loadWatermarkFingerprint } from "@/lib/watermark-fingerprint.server";
import { readFeedImages } from "@/lib/site-feed/complete-read.server";
/**
 * Logica feedului de proprietăți, într-un singur loc.
 * Este folosită de ambele prefixe de rute:
 *  - /api/public/sites/v1/*   (feed site/portal, token de site)
 *  - /api/public/portal/v1/*  (cheie emisă de Habitoo pentru un portal)
 * Nu există o a doua implementare paralelă pentru proprietăți.
 */
import { selectedPropertyIdsForPortal } from "./selection.server";
import { AGENCY_SITE_PORTAL_KEY, feedSelectionPortal } from "./agency-site";
import {
  errorResponse,
  jsonResponse,
  FEED_API_VERSION,
  type FeedAuthOk,
} from "@/lib/site-feed/auth.server";
import { feedUrlsForRequest } from "@/lib/site-feed/config";
import {
  buildPaginatedFeed,
  isPropertyFeedEligible,
  agencyLogoFeedUrl,
  httpsUrlOrNull,
  mapAgent,
  mapPropertyToFeed,
  feedCommissionPortal,
  feedCommissionSignalPortal,
  parsePagination,
  FEED_PUBLIC_STATUSES,
  type ProfileRow,
  type PropertyImageRow,
  type PropertyRow,
  type MapPropertyOptions,
} from "@/lib/site-feed/mapper";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type FeedHandlerResult = { response: Response; items?: number };

type CommissionReader = { from: (table: "organizations") => any };

/**
 * Implicitele de comision ale agenției, citite o singură dată pe cerere și numai pentru
 * tokenul de index al unui portal care primește comisionul ofertei. Altfel `undefined`.
 * Pentru portalurile din `feedCommissionSignalPortal` se adaugă data ultimei modificări a agenției.
 */
export async function feedCommissionOption(db: CommissionReader, auth: Pick<FeedAuthOk, "portal" | "organizationId">): Promise<MapPropertyOptions["commission"]> {
  if (!feedCommissionPortal(auth.portal)) return undefined;
  const { data, error } = await db.from("organizations").select("default_commission_sale, default_commission_rent, updated_at").eq("id", auth.organizationId).maybeSingle();
  if (error) throw error;
  const agency = data ? { default_commission_sale: data.default_commission_sale ?? null, default_commission_rent: data.default_commission_rent ?? null } : null;
  return feedCommissionSignalPortal(auth.portal) ? { agency, agencyChangedAt: data?.updated_at ?? null } : { agency };
}

function missingScope(scope: string): FeedHandlerResult {
  return { response: errorResponse(403, `Missing scope: ${scope}`), items: 0 };
}

function hasScope(auth: FeedAuthOk, scope: string): boolean {
  return auth.scopes.length === 0 ? false : auth.scopes.includes(scope);
}

/** Gard reutilizabil pentru rutele care scriu date. `null` = permis. */
export function requireFeedScope(auth: FeedAuthOk, scope: string): FeedHandlerResult | null {
  return hasScope(auth, scope) ? null : missingScope(scope);
}

/** Portalurile pe care oferta este publicată activ (model generic + legacy). */
export async function portalKeysFor(
  organizationId: string,
  propertyIds: string[],
): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  if (!propertyIds.length) return result;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // PB1: o pagină de feed × portaluri poate trece de 1.000 de rânduri; citire completă, cu ordine stabilă.
  const { readPortalRows } = await import("@/lib/portals/paginated-read.server");
  const [publications, listings] = await Promise.all([
    readPortalRows(() => supabaseAdmin
      .from("portal_publications")
      .select("property_id, portal_key")
      .eq("organization_id", organizationId)
      .eq("enabled", true)
      .in("property_id", propertyIds)),
    readPortalRows(() => supabaseAdmin
      .from("portal_listings")
      .select("property_id, portal")
      .eq("organization_id", organizationId)
      .in("status", ["published", "updated"])
      .in("property_id", propertyIds)),
  ]);
  const push = (propertyId: string, portal: string) => {
    const list = result.get(propertyId) ?? [];
    if (!list.includes(portal)) list.push(portal);
    result.set(propertyId, list);
  };
  // Site-ul privat al agenției nu este un portal public: nu apare în listă.
  for (const row of publications.data ?? []) if (row.portal_key !== AGENCY_SITE_PORTAL_KEY) push(row.property_id, row.portal_key);
  for (const row of listings.data ?? []) push(row.property_id, row.portal);
  return result;
}

/**
 * Ofertele bifate pentru un portal anume. Feedul citit de un portal (ClickImob
 * etc.) trebuie să conțină DOAR aceste oferte: dacă o ofertă retrasă rămâne în
 * feed, portalul o reimportă la următoarea citire și retragerea nu are efect.
 */
export async function handlePropertiesList(
  request: Request,
  auth: FeedAuthOk,
): Promise<FeedHandlerResult> {
  if (!hasScope(auth, "feed:read")) return missingScope("feed:read");
  const url = new URL(request.url);
  const { page, perPage } = parsePagination(url);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const from = (page - 1) * perPage;
  // Cheie de portal → feed restrâns la ofertele bifate pentru acel portal.
  // Agenție ClickImob în grație: listă goală, ca ClickImob să retragă ofertele.
  const selectedIds = auth.indexStatus === "grace"
    ? []
    : feedSelectionPortal(auth)
    ? await selectedPropertyIdsForPortal(auth.organizationId, feedSelectionPortal(auth)!)
    : null;
  if (selectedIds !== null && selectedIds.length === 0) {
    const empty = buildPaginatedFeed({
      data: [],
      total: 0,
      page,
      perPage,
      requestUrl: url,
    });
    return {
      response: jsonResponse({ ...empty, api_version: FEED_API_VERSION }, 200, 60),
      items: 0,
    };
  }
  const baseQuery = () => {
    const query = supabaseAdmin
      .from("properties")
      .select("*", { count: "exact" })
      .eq("organization_id", auth.organizationId)
      .eq("publish_status", "published")
      .is("deleted_at", null)
      .in("status", [...FEED_PUBLIC_STATUSES]);
    return selectedIds ? query.in("id", selectedIds) : query;
  };

  let { data, count, error } = await baseQuery()
    .order("updated_at", { ascending: false })
    .range(from, from + perPage - 1);
  if (error?.code === "PGRST103") {
    // Pagină peste last_page: 200 cu data=[] și metadata consistentă.
    const head = await baseQuery().range(0, 0);
    if (head.error) throw head.error;
    data = [];
    count = head.count ?? 0;
    error = null;
  }
  if (error) throw error;

  const rows = await hydratePropertyPortalTexts(supabaseAdmin, auth.organizationId, feedSelectionPortal(auth), ((data ?? []) as PropertyRow[]).filter(isPropertyFeedEligible));
  const ids = rows.map((r) => r.id);
  const agentIds = [
    ...new Set(rows.map((r) => r.assigned_to).filter((v): v is string => Boolean(v))),
  ];

  const [images, agents, portalsByProperty] = await Promise.all([
    ids.length
      ? readFeedImages<PropertyImageRow>(supabaseAdmin, auth.organizationId, ids)
      : Promise.resolve({ data: [] as PropertyImageRow[], error: null }),
    agentIds.length
      ? supabaseAdmin.from("profiles").select("id, full_name").in("id", agentIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string }[], error: null }),
    portalKeysFor(auth.organizationId, ids),
  ]);
  if (images.error) throw images.error;
  if (agents.error) throw agents.error;

  const imagesByProperty = new Map<string, PropertyImageRow[]>();
  for (const img of (images.data ?? []) as PropertyImageRow[]) {
    const list = imagesByProperty.get(img.property_id) ?? [];
    list.push(img);
    imagesByProperty.set(img.property_id, list);
  }
  const agentById = new Map((agents.data ?? []).map((a) => [a.id, a]));

  const { baseUrl, publicSiteUrl } = feedUrlsForRequest(url);
  const watermark = await loadWatermarkFingerprint(supabaseAdmin, auth.organizationId);
  const commission = await feedCommissionOption(supabaseAdmin, auth);
  const feed = buildPaginatedFeed({
    data: rows.map((row) =>
      mapPropertyToFeed(row, {
        baseUrl,
        publicSiteUrl,
        images: imagesByProperty.get(row.id) ?? [],
        agent: row.assigned_to ? (agentById.get(row.assigned_to) ?? null) : null,
        portalKeys: portalsByProperty.get(row.id) ?? [],
        watermark,
        commission,
      }),
    ),
    total: count ?? 0,
    page,
    perPage,
    requestUrl: url,
  });

  return {
    response: jsonResponse({ ...feed, api_version: FEED_API_VERSION }, 200, 60),
    items: feed.data.length,
  };
}

export async function handlePropertyDetail(
  request: Request,
  auth: FeedAuthOk,
  rawId: string,
): Promise<FeedHandlerResult> {
  if (!hasScope(auth, "feed:read")) return missingScope("feed:read");
  const id = rawId.trim();
  if (!id || id.length > 64) {
    return { response: errorResponse(400, "Invalid property id."), items: 0 };
  }
  if (auth.indexStatus === "grace") {
    return { response: errorResponse(404, "Property not found."), items: 0 };
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const query = supabaseAdmin
    .from("properties")
    .select("*")
    .eq("organization_id", auth.organizationId)
    .limit(1);
  const { data, error } = UUID_RE.test(id)
    ? await query.eq("id", id)
    : await query.eq("reference", id);
  if (error) throw error;

  let row = (data ?? [])[0] as PropertyRow | undefined;
  if (!row || !isPropertyFeedEligible(row)) {
    return { response: errorResponse(404, "Property not found."), items: 0 };
  }
  // Pentru o cheie de portal, oferta există doar dacă este bifată pentru el.
  if (feedSelectionPortal(auth)) {
    const selected = await selectedPropertyIdsForPortal(auth.organizationId, feedSelectionPortal(auth)!);
    if (!selected.includes(row.id)) {
      return { response: errorResponse(404, "Property not found."), items: 0 };
    }
  }

  [row] = await hydratePropertyPortalTexts(supabaseAdmin, auth.organizationId, feedSelectionPortal(auth), [row]);

  const [images, agent, portalsByProperty] = await Promise.all([
    supabaseAdmin
      .from("property_images")
      .select("*")
      .eq("organization_id", auth.organizationId)
      .eq("property_id", row.id)
      .eq("include_in_publish", true)
      .eq("is_confidential", false),
    row.assigned_to
      ? supabaseAdmin
          .from("profiles")
          .select("id, full_name")
          .eq("id", row.assigned_to)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    portalKeysFor(auth.organizationId, [row.id]),
  ]);
  if (images.error) throw images.error;
  if ("error" in agent && agent.error) throw agent.error;

  const { baseUrl, publicSiteUrl } = feedUrlsForRequest(new URL(request.url));
  const mapped = mapPropertyToFeed(row, {
    baseUrl,
    publicSiteUrl,
    images: (images.data ?? []) as PropertyImageRow[],
    agent: agent.data ?? null,
    portalKeys: portalsByProperty.get(row.id) ?? [],
    watermark: await loadWatermarkFingerprint(supabaseAdmin, auth.organizationId),
    commission: await feedCommissionOption(supabaseAdmin, auth),
  });

  return {
    response: jsonResponse({ data: mapped, api_version: FEED_API_VERSION }, 200, 60),
    items: 1,
  };
}

export async function handleAgentsList(
  request: Request,
  auth: FeedAuthOk,
): Promise<FeedHandlerResult> {
  if (!hasScope(auth, "agents:read") && !hasScope(auth, "feed:read")) {
    return missingScope("agents:read");
  }
  const url = new URL(request.url);
  const { page, perPage } = parsePagination(url);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const from = (page - 1) * perPage;
  const baseQuery = () =>
    supabaseAdmin
      .from("profiles")
      .select("*", { count: "exact" })
      .eq("organization_id", auth.organizationId)
      .eq("is_active", true);

  let { data, count, error } = await baseQuery()
    .order("full_name", { ascending: true })
    .range(from, from + perPage - 1);
  if (error?.code === "PGRST103") {
    const head = await baseQuery().range(0, 0);
    data = [];
    count = head.count ?? 0;
    error = null;
  }
  if (error) throw error;

  // Feedul unui portal primește emailul și telefonul de portal ale agentului, dacă sunt setate.
  const { withPortalAgentContacts } = await import("@/lib/portals/agent-contact.server");
  const agentRows = await withPortalAgentContacts(supabaseAdmin, feedSelectionPortal(auth), (data ?? []) as ProfileRow[]);

  const feed = buildPaginatedFeed({
    data: agentRows.map((p) => mapAgent(p, feedUrlsForRequest(url).baseUrl)),
    total: count ?? 0,
    page,
    perPage,
    requestUrl: url,
  });

  return {
    response: jsonResponse({ ...feed, api_version: FEED_API_VERSION }, 200, 60),
    items: feed.data.length,
  };
}

/** Identitatea publică a agenției: doar nume și URL logo stabil. */
export async function handleAgency(
  request: Request,
  auth: FeedAuthOk,
): Promise<FeedHandlerResult> {
  if (!hasScope(auth, "agents:read") && !hasScope(auth, "feed:read")) {
    return missingScope("agents:read");
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("organizations")
    .select("id, name, logo_path, logo_url")
    .eq("id", auth.organizationId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { response: errorResponse(404, "Agency not found."), items: 0 };
  const hasLogo = Boolean(data.logo_path?.trim()) || Boolean(httpsUrlOrNull(data.logo_url));
  const { baseUrl } = feedUrlsForRequest(new URL(request.url));
  return {
    response: jsonResponse(
      {
        data: { nume: data.name, logo: agencyLogoFeedUrl(data.id, hasLogo, baseUrl) },
        api_version: FEED_API_VERSION,
      },
      200,
      60,
    ),
    items: 1,
  };
}
