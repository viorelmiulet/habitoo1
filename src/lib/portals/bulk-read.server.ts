/**
 * PB1, PB2 — citirile ferestrei de grup și ale panoului de progres, scoase din `bulk.functions.ts` ca site-ul și
 * aplicația de telefon (MB3) să le cheme din același loc. Drepturile le verifică apelantul (`resolvePublishingOrg`).
 */
import { FACEBOOK_CATALOG_PORTAL_KEY } from "@/lib/facebook-catalog-status";
import { BULK_CATALOG_NAME } from "@/lib/portals/bulk-catalog";
import { portalConnectionReady } from "@/lib/portals/clickimob/connection-ready";
import { isPortalCovered, portalDisplayName, PORTALS } from "@/lib/portals/registry";

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Portalurile activate ale agenției, cu locurile folosite și limita; Catalog Facebook doar conectat și cu drept. */
export async function loadPortalBulkOverview(input: { organizationId: string; agentOnly: boolean }) {
    const admin = await loadAdmin();
    const { readPortalRows } = await import("@/lib/portals/paginated-read.server");
    // Catalog Facebook: doar conectat și cu drept de modificare; o citire eșuată îl ascunde.
    const catalog = await import("@/lib/portals/bulk-catalog.server")
      .then((module) => module.loadCatalogBulkAccess(admin, input))
      .catch(() => ({ connected: false, canEdit: false }));
    const [{ data: connections }, { data: keys }, { data: limits }, { data: publications }] = await Promise.all([
      readPortalRows(() => admin.from("portal_connections").select("portal,status,activated").eq("organization_id", input.organizationId)),
      readPortalRows(() => admin.from("portal_api_keys").select("portal").eq("organization_id", input.organizationId).eq("status", "active")),
      readPortalRows(() => admin.from("portal_slot_limits").select("portal_key,total_slots").eq("organization_id", input.organizationId)),
      readPortalRows(() => admin.from("portal_publications").select("portal_key").eq("organization_id", input.organizationId).eq("enabled", true)),
    ]);
    const keyed = new Set((keys ?? []).map((row) => row.portal));
    const catalogEntry = catalog.connected && catalog.canEdit ? [{
      portalId: FACEBOOK_CATALOG_PORTAL_KEY, name: BULK_CATALOG_NAME, configured: true,
      feedOnly: true, promotionFlag: false,
      used: (publications ?? []).filter((row) => row.portal_key === FACEBOOK_CATALOG_PORTAL_KEY).length,
      limit: null as number | null,
    }] : [];
    const portalEntries = PORTALS.filter((portal) => !isPortalCovered(portal.id) && (connections ?? []).some((row) => row.portal === portal.id && row.activated === true)).map((portal) => {
      const connection = (connections ?? []).find((row) => row.portal === portal.id);
      const pushSupported = portal.capabilities.includes("publish_listing") && !portal.capabilities.includes("feed_pull");
      const configured = portal.status === "available" && (pushSupported ? portalConnectionReady(portal.id, connection) : keyed.has(portal.id) || portalConnectionReady(portal.id, connection));
      return {
        portalId: portal.id, name: portalDisplayName(portal.id), configured,
        feedOnly: !pushSupported, promotionFlag: portal.supports_promoted_flag === true,
        used: (publications ?? []).filter((row) => row.portal_key === portal.id).length,
        limit: (limits ?? []).find((row) => row.portal_key === portal.id)?.total_slots ?? null,
      };
    });
    return [...catalogEntry, ...portalEntries];
}

/** Progresul acțiunilor în grup pornite de utilizator, neînchise încă; `since` = momentul până la care le-a închis. */
export async function loadPortalBulkActivity(input: { organizationId: string; userId: string; since?: string | undefined }) {
    const { buildBulkActivity, BULK_PROGRESS_WINDOW_MS } = await import("@/lib/portals/bulk-progress");
    const floor = Date.now() - BULK_PROGRESS_WINDOW_MS;
    const closed = input.since ? Date.parse(input.since) : Number.NaN;
    // +1 ms: momentul închiderii vine cu microsecunde, iar aici ajunge rotunjit în jos.
    const since = new Date(Number.isFinite(closed) ? Math.max(closed + 1, floor) : floor).toISOString();
    const admin = await loadAdmin();
    const { data: raw, error } = await admin.rpc("portal_bulk_activity", { _org: input.organizationId, _user: input.userId, _since: since });
    if (error) throw new Error("Progresul nu a putut fi citit.");
    return buildBulkActivity(raw as never, (portalId) => (portalId === FACEBOOK_CATALOG_PORTAL_KEY ? BULK_CATALOG_NAME : portalDisplayName(portalId)));
}
