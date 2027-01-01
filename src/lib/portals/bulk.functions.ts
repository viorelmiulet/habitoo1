import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { resolvePublishingOrg } from "@/lib/portals.functions";
import { isPortalCovered, portalDisplayName, PORTALS } from "@/lib/portals/registry";
import { portalConnectionReady } from "@/lib/portals/clickimob/connection-ready";
import { FACEBOOK_CATALOG_PORTAL_KEY, type FacebookListingReason } from "@/lib/facebook-catalog-status";
import { BULK_CATALOG_NAME } from "@/lib/portals/bulk-catalog";
import { loadBulkSelectionState, PORTAL_BULK_MAX_ITEMS, PORTAL_BULK_MAX_PROPERTIES, startPortalBulkJobCore, startPortalBulkSelectionCore } from "@/lib/portals/bulk-start.server";

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const itemSchema = z.object({
  propertyId: z.string().uuid(), portalId: z.string().min(1).max(40),
  enabled: z.boolean(), promoted: z.boolean().nullable().optional(),
});

export const getPortalBulkOverview = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ organizationId: z.string().uuid().optional() }).parse(input))
  .handler(async ({ data, context }) => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(context as never, data.organizationId);
    const admin = await loadAdmin();
    const { readPortalRows } = await import("@/lib/portals/paginated-read.server");
    // Catalog Facebook: doar conectat și cu drept de modificare; o citire eșuată îl ascunde.
    const catalog = await import("@/lib/portals/bulk-catalog.server")
      .then((module) => module.loadCatalogBulkAccess(admin, { organizationId, agentOnly }))
      .catch(() => ({ connected: false, canEdit: false }));
    const [{ data: connections }, { data: keys }, { data: limits }, { data: publications }] = await Promise.all([
      readPortalRows(() => admin.from("portal_connections").select("portal,status,activated").eq("organization_id", organizationId)),
      readPortalRows(() => admin.from("portal_api_keys").select("portal").eq("organization_id", organizationId).eq("status", "active")),
      readPortalRows(() => admin.from("portal_slot_limits").select("portal_key,total_slots").eq("organization_id", organizationId)),
      readPortalRows(() => admin.from("portal_publications").select("portal_key").eq("organization_id", organizationId).eq("enabled", true)),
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
  });

/** Bifa și eligibilitatea din Catalog Facebook pentru anunțurile din pagină; agentul primește doar anunțurile lui. */
export const getFacebookCatalogBulkCells = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ organizationId: z.string().uuid().optional(), propertyIds: z.array(z.string().uuid()).max(100) }).parse(input))
  .handler(async ({ data, context }): Promise<{ available: boolean; cells: Record<string, { enabled: boolean; reason: FacebookListingReason | null }> }> => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(context as never, data.organizationId);
    const admin = await loadAdmin();
    const server = await import("@/lib/portals/bulk-catalog.server");
    const access = await server.loadCatalogBulkAccess(admin, { organizationId, agentOnly });
    if (!access.connected || !access.canEdit || data.propertyIds.length === 0) return { available: access.connected && access.canEdit, cells: {} };
    const state = await server.loadCatalogBulkState(admin, { organizationId, agentOnly, userId: context.userId, propertyIds: data.propertyIds });
    const cells: Record<string, { enabled: boolean; reason: FacebookListingReason | null }> = {};
    for (const id of state.known) {
      if (state.owned && !state.owned.has(id)) continue;
      cells[id] = { enabled: state.enabledIds.has(id), reason: state.reasons.get(id) ?? null };
    }
    return { available: true, cells };
  });


export const startPortalBulkJob = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ organizationId: z.string().uuid().optional(), items: z.array(itemSchema).min(1).max(PORTAL_BULK_MAX_ITEMS) }).parse(input))
  .handler(async ({ data, context }) => {
    const { organizationId, superadmin, agentOnly } = await resolvePublishingOrg(context as never, data.organizationId);
    // HP4: aceeași pornire de lot ca la propunerile aprobate ale lui Habi.
    const started = await startPortalBulkJobCore({ organizationId, superadmin, agentOnly, userId: context.userId, items: data.items });
    return { jobId: started.jobId, queued: started.queued, skipped: started.skipped.length };
  });

/** PB1: numerele ferestrei de grup, din starea completă citită pe server. O citire eșuată întoarce eroare, nu zerouri. */
export const getPortalBulkSelectionState = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({
    organizationId: z.string().uuid().optional(),
    propertyIds: z.array(z.string().uuid()).min(1).max(PORTAL_BULK_MAX_PROPERTIES),
    enabled: z.boolean(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(context as never, data.organizationId);
    return loadBulkSelectionState({ organizationId, agentOnly, userId: context.userId, propertyIds: data.propertyIds, enabled: data.enabled });
  });

/**
 * PB1: publicarea sau retragerea în grup. Clientul trimite anunțurile și portalurile bifate; serverul recitește
 * starea reală, numără separat ce este deja în starea cerută și împarte restul în loturi, într-o singură acțiune.
 */
export const startPortalBulkSelection = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({
    organizationId: z.string().uuid().optional(),
    propertyIds: z.array(z.string().uuid()).min(1).max(PORTAL_BULK_MAX_PROPERTIES),
    portals: z.array(z.object({ portalId: z.string().min(1).max(40), promoted: z.boolean().nullable().optional() })).min(1).max(100),
    enabled: z.boolean(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { organizationId, superadmin, agentOnly } = await resolvePublishingOrg(context as never, data.organizationId);
    return startPortalBulkSelectionCore({ organizationId, superadmin, agentOnly, userId: context.userId, propertyIds: data.propertyIds, portals: data.portals, enabled: data.enabled });
  });

/**
 * PB2: progresul acțiunilor în grup pornite de utilizator, neînchise încă: anunțuri gata și rezultatul pe portaluri.
 * `since` = momentul până la care utilizatorul a închis rezultatele; fără el, ultimele 24 de ore.
 */
export const getPortalBulkActivity = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ organizationId: z.string().uuid().optional(), since: z.string().max(40).optional() }).parse(input))
  .handler(async ({ data, context }) => {
    const { organizationId } = await resolvePublishingOrg(context as never, data.organizationId);
    const { buildBulkActivity, BULK_PROGRESS_WINDOW_MS } = await import("@/lib/portals/bulk-progress");
    const floor = Date.now() - BULK_PROGRESS_WINDOW_MS;
    const closed = data.since ? Date.parse(data.since) : Number.NaN;
    // +1 ms: momentul închiderii vine cu microsecunde, iar aici ajunge rotunjit în jos.
    const since = new Date(Number.isFinite(closed) ? Math.max(closed + 1, floor) : floor).toISOString();
    const admin = await loadAdmin();
    const { data: raw, error } = await admin.rpc("portal_bulk_activity", { _org: organizationId, _user: context.userId, _since: since });
    if (error) throw new Error("Progresul nu a putut fi citit.");
    return buildBulkActivity(raw as never, (portalId) => (portalId === FACEBOOK_CATALOG_PORTAL_KEY ? BULK_CATALOG_NAME : portalDisplayName(portalId)));
  });

export const getPortalBulkJob = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ jobId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const admin = await loadAdmin();
    const { readPortalRows } = await import("@/lib/portals/paginated-read.server");
    const { data: job } = await context.supabase.from("portal_bulk_jobs").select("*").eq("id", data.jobId).maybeSingle();
    if (!job) throw new Error("Jobul nu a fost găsit.");
    const { data: items } = await readPortalRows(() => context.supabase.from("portal_bulk_items").select("*").eq("job_id", data.jobId).order("created_at"));
    const propertyIds = [...new Set((items ?? []).map((item) => item.property_id))];
    const { data: properties } = propertyIds.length ? await readPortalRows(() => admin.from("properties").select("id,reference,title").in("id", propertyIds)) : { data: [] };
    return { job, items: (items ?? []).map((item) => ({ ...item, property: (properties ?? []).find((property) => property.id === item.property_id) ?? null })) };
  });
