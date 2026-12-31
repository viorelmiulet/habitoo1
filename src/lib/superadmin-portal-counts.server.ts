// MP3: câte anunțuri sunt publicate pe fiecare portal, pentru Dashboardul SuperAdmin. Aceeași regulă ca site-ul și
// telefonul (`computeOrgPortalStates` → `portalStateBucket`), adunată pe agențiile primite; numai citiri.
import { publishedFigure, tallyPublishedCells, type PortalPublishedFigure, type PortalPublishedTally } from "@/lib/superadmin-portals";

/** Citirea trece prin toate anunțurile agențiilor, deci rezultatul se ține minte câteva minute. */
export const PORTAL_COUNTS_TTL_MS = 5 * 60_000;

let cache: { key: string; at: number; value: Map<string, PortalPublishedFigure> } | null = null;

/** Doar pentru teste. */
export function resetPortalPublishedCountsCache() { cache = null; }

/**
 * Numărul pe portal pentru agențiile date (cel care cheamă a scos deja agențiile de test și demonstrative).
 * Un portal care trimite confirmări (`partner_api_publications`, mediul live) are numărate confirmările; unul care
 * nu trimite are numărate anunțurile eligibile din feed, cu `inFeed: true`.
 */
export async function loadPortalPublishedCounts(organizationIds: readonly string[]): Promise<Map<string, PortalPublishedFigure>> {
  const ids = [...new Set(organizationIds)].sort();
  if (ids.length === 0) return new Map();
  const key = ids.join(",");
  if (cache && cache.key === key && Date.now() - cache.at < PORTAL_COUNTS_TTL_MS) return cache.value;

  const { withCompletePortalCatalog } = await import("@/lib/portal-catalog.server");
  const value = await withCompletePortalCatalog(async () => {
    const { computeOrgPortalStates } = await import("@/lib/portals.functions");
    const tally = new Map<string, PortalPublishedTally>();
    // Agențiile se citesc pe rând, ca la unitățile ansamblurilor: cel mult șapte citiri deschise odată, oricâte agenții sunt.
    for (const id of ids) {
      for (const cells of (await computeOrgPortalStates(id)).values()) tallyPublishedCells(tally, cells);
    }
    const confirming = await portalsSendingConfirmations([...tally].filter(([, t]) => t.inFeed > 0).map(([portal]) => portal), ids);
    return new Map([...tally].map(([portal, t]) => [portal, publishedFigure(t, confirming.has(portal))]));
  });
  cache = { key, at: Date.now(), value };
  return value;
}

/** Portalurile care au trimis măcar un răspuns în mediul live pentru agențiile date. */
async function portalsSendingConfirmations(portals: readonly string[], organizationIds: readonly string[]): Promise<Set<string>> {
  if (portals.length === 0) return new Set();
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const found = await Promise.all(
    portals.map(async (portal) => {
      const { count, error } = await admin
        .from("partner_api_publications")
        .select("portal", { count: "exact", head: true })
        .eq("portal", portal)
        .eq("environment", "live")
        .in("organization_id", [...organizationIds]);
      if (error) throw new Error(`Nu am putut citi răspunsurile portalului: ${error.message}`);
      return (count ?? 0) > 0 ? portal : null;
    }),
  );
  return new Set(found.filter((portal): portal is string => portal !== null));
}

/**
 * Numărătoarea pentru Dashboardul SuperAdmin: agențiile cu portaluri activate, fără cele de test și demonstrative.
 * Cel care cheamă a verificat deja rolul de superadmin.
 */
export async function superadminPortalCountsCore(): Promise<Record<string, PortalPublishedFigure>> {
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const [orgs, conns] = await Promise.all([
    admin.from("organizations").select("id,is_demo,review_demo"),
    admin.from("portal_connections").select("organization_id").eq("activated", true).neq("portal", "facebook_catalog"),
  ]);
  const failed = orgs.error ?? conns.error;
  if (failed) throw new Error(`Numărul de anunțuri publicate nu a putut fi citit: ${failed.message}`);
  const real = new Set((orgs.data ?? []).filter((o) => !(o.is_demo || o.review_demo)).map((o) => o.id));
  const ids = [...new Set((conns.data ?? []).map((c) => c.organization_id))].filter((id) => real.has(id));
  return Object.fromEntries(await loadPortalPublishedCounts(ids));
}
