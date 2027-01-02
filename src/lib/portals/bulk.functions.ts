import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { resolvePublishingOrg } from "@/lib/portals.functions";
import type { FacebookListingReason } from "@/lib/facebook-catalog-status";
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
    const { loadPortalBulkOverview } = await import("@/lib/portals/bulk-read.server");
    return loadPortalBulkOverview({ organizationId, agentOnly });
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
    const { loadPortalBulkActivity } = await import("@/lib/portals/bulk-read.server");
    return loadPortalBulkActivity({ organizationId, userId: context.userId, since: data.since });
  });

/** RG2: „Reîncearcă cele eșuate” din fereastra de progres: numai retragerile proprii eșuate pentru că portalul era dezactivat. */
export const retryPortalBulkFailed = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ organizationId: z.string().uuid().optional(), since: z.string().max(40).optional() }).parse(input))
  .handler(async ({ data, context }) => {
    const { organizationId } = await resolvePublishingOrg(context as never, data.organizationId);
    const { retryDeactivatedBulkFailuresCore } = await import("@/lib/portals/bulk-start.server");
    return retryDeactivatedBulkFailuresCore({ organizationId, userId: context.userId, since: data.since });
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
