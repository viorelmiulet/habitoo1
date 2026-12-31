/**
 * Pornirea unui lot de publicare sau de retragere pe portaluri (`portal_bulk_jobs` + `portal_bulk_items`).
 *
 * Un singur drum pentru lista Proprietăți (`startPortalBulkJob`) și pentru propunerile aprobate ale lui Habi (HP4):
 * aceleași verificări de portal activat, drept asupra anunțului, contact al agentului și locuri, apoi o singură
 * tranzacție (`start_portal_bulk_job`) care scrie lotul, elementele lui și pornește workerul. Nu există altă coadă.
 */
import { FACEBOOK_CATALOG_PORTAL_KEY, type FacebookListingReason } from "@/lib/facebook-catalog-status";
import { planCatalogBulk, splitBulkItems } from "@/lib/portals/bulk-catalog";
import { resolveListingContact } from "@/lib/portals/listing-contact";
import { getPortalDefinition, isPortalCovered, portalDisplayName } from "@/lib/portals/registry";

/** Câte perechi anunț–portal acoperă cel mult un lot. */
export const PORTAL_BULK_MAX_ITEMS = 500;

export type PortalBulkItem = { propertyId: string; portalId: string; enabled: boolean; promoted?: boolean | null | undefined };
export type PortalBulkSkipped = { item: PortalBulkItem; message: string };
export type PortalBulkStart = { jobId: string; queued: number; accepted: PortalBulkItem[]; skipped: PortalBulkSkipped[] };

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

type Admin = Awaited<ReturnType<typeof loadAdmin>>;

/**
 * De ce nu poate pleca fiecare anunț pe niciun portal (contactul agentului responsabil), citit în lot: două citiri
 * la 200 de anunțuri, nu două la fiecare anunț.
 */
export async function loadListingContactBlocks(admin: Admin, propertyIds: readonly string[]): Promise<Map<string, string | null>> {
  const ids = [...new Set(propertyIds)];
  const blocks = new Map<string, string | null>();
  for (let at = 0; at < ids.length; at += 200) {
    const part = ids.slice(at, at + 200);
    const { data: properties, error } = await admin.from("properties").select("id, assigned_to").in("id", part);
    if (error) throw new Error("Agentul responsabil nu a putut fi citit.");
    const assigned = new Map(((properties ?? []) as { id: string; assigned_to: string | null }[]).map((row) => [row.id, row.assigned_to]));
    const agentIds = [...new Set([...assigned.values()].filter((id): id is string => typeof id === "string" && id !== ""))];
    const { data: agents, error: agentError } = agentIds.length > 0
      ? await admin.from("profiles").select("id, full_name, email, phone").in("id", agentIds)
      : { data: [], error: null };
    if (agentError) throw new Error("Datele de contact ale agentului nu au putut fi citite.");
    const byId = new Map(((agents ?? []) as { id: string; full_name: string | null; email: string | null; phone: string | null }[]).map((row) => [row.id, row]));
    for (const id of part) {
      const assignedTo = assigned.get(id) ?? null;
      const result = resolveListingContact({ assignedTo, agent: assignedTo ? (byId.get(assignedTo) ?? null) : null });
      blocks.set(id, result.ok ? null : result.message);
    }
  }
  return blocks;
}

export async function startPortalBulkJobCore(input: {
  organizationId: string;
  superadmin: boolean;
  agentOnly: boolean;
  userId: string;
  items: PortalBulkItem[];
  /** Elemente sărite de apelant înainte de verificările de aici; apar în lot cu motivul lor. */
  alreadySkipped?: PortalBulkSkipped[];
}): Promise<PortalBulkStart> {
  const { organizationId, superadmin, agentOnly, userId } = input;
  const items = input.items.slice(0, PORTAL_BULK_MAX_ITEMS);
  const admin = await loadAdmin();
  // IP4: agenția demonstrativă nu bifează nimic în lot; un lot numai cu debifări trece.
  if (items.some((item) => item.enabled)) {
    const { assertReviewDemoAllows } = await import("@/lib/review-demo.server");
    await assertReviewDemoAllows(organizationId, "publish", admin);
  }
  const { readPortalRows } = await import("@/lib/portals/paginated-read.server");
  const { assertPortalPropertyAccess } = await import("@/lib/portals.functions");
  const [{ data: connections }, { data: limits }, { data: current }] = await Promise.all([
    readPortalRows(() => admin.from("portal_connections").select("portal,activated").eq("organization_id", organizationId)),
    readPortalRows(() => admin.from("portal_slot_limits").select("portal_key,total_slots").eq("organization_id", organizationId)),
    readPortalRows(() => admin.from("portal_publications").select("property_id,portal_key,enabled,promoted").eq("organization_id", organizationId)),
  ]);
  const active = new Set((connections ?? []).filter((row) => row.activated === true).map((row) => row.portal));
  const accepted: PortalBulkItem[] = [];
  const skipped: PortalBulkSkipped[] = [...(input.alreadySkipped ?? [])];
  const split = splitBulkItems(items);
  const contactBlocks = await loadListingContactBlocks(admin, split.portals.filter((item) => item.enabled).map((item) => item.propertyId));
  const allowed = new Map<string, string | null>();
  for (const item of split.portals) {
    try {
      const portal = getPortalDefinition(item.portalId);
      if (!portal || isPortalCovered(item.portalId) || (!superadmin && !active.has(item.portalId))) throw new Error("Portalul nu este activat pentru agenție.");
      if (item.promoted === true && (!item.enabled || portal.supports_promoted_flag !== true)) throw new Error("Promovarea este permisă doar pentru un anunț bifat pe un portal compatibil.");
      if (!allowed.has(item.propertyId)) {
        allowed.set(item.propertyId, await assertPortalPropertyAccess({ organizationId, propertyId: item.propertyId, agentOnly, userId }).then(() => null, (error: unknown) => (error instanceof Error ? error.message : "Element respins.")));
      }
      const denied = allowed.get(item.propertyId);
      if (denied) throw new Error(denied);
      if (item.enabled) {
        const blocked = contactBlocks.get(item.propertyId) ?? null;
        if (blocked) throw new Error(blocked);
      }
      accepted.push(item);
    } catch (error) {
      skipped.push({ item, message: error instanceof Error ? error.message : "Element respins." });
    }
  }
  // Catalog Facebook: aceleași verificări de drept și eligibilitate ca la bifa din fișă, fără locuri sau promovare.
  if (split.catalog.length > 0) {
    const server = await import("@/lib/portals/bulk-catalog.server");
    const { FACEBOOK_CATALOG_MANAGER_ONLY } = await import("@/lib/facebook-catalog-listings.functions");
    const { PORTAL_AGENT_NOT_RESPONSIBLE } = await import("@/lib/portals.functions");
    const access = await server.loadCatalogBulkAccess(admin, { organizationId, agentOnly });
    const state = access.connected && access.canEdit
      ? await server.loadCatalogBulkState(admin, {
          organizationId, agentOnly, userId,
          propertyIds: split.catalog.map((item) => item.propertyId),
          eligibilityFor: split.catalog.filter((item) => item.enabled).map((item) => item.propertyId),
        })
      : { known: new Set<string>(), owned: null, enabledIds: new Set<string>(), reasons: new Map<string, FacebookListingReason | null>() };
    const plan = planCatalogBulk({
      items: split.catalog, connected: access.connected, canEdit: access.canEdit,
      deniedMessage: FACEBOOK_CATALOG_MANAGER_ONLY, notOwnedMessage: PORTAL_AGENT_NOT_RESPONSIBLE, ...state,
    });
    accepted.push(...plan.accepted.map((item) => ({ ...item, promoted: null })));
    skipped.push(...plan.skipped);
  }
  for (const limit of limits ?? []) {
    if (limit.total_slots === null || limit.portal_key === FACEBOOK_CATALOG_PORTAL_KEY) continue;
    const used = (current ?? []).filter((row) => row.portal_key === limit.portal_key && row.enabled).length;
    let delta = 0;
    for (const item of accepted.filter((entry) => entry.portalId === limit.portal_key)) {
      const before = (current ?? []).find((row) => row.property_id === item.propertyId && row.portal_key === item.portalId)?.enabled === true;
      if (before !== item.enabled) delta += item.enabled ? 1 : -1;
    }
    if (used + delta > limit.total_slots) {
      const blocked = accepted.filter((entry) => entry.portalId === limit.portal_key && entry.enabled);
      for (const item of blocked) skipped.push({ item, message: `Depășești limita de locuri pe ${portalDisplayName(item.portalId)}.` });
      for (const item of blocked) accepted.splice(accepted.indexOf(item), 1);
    }
  }
  // O singură tranzacție: lotul, toate anunțurile și armarea workerului.
  const { data: started, error } = await admin.rpc("start_portal_bulk_job", {
    _org: organizationId,
    _requested_by: userId,
    _accepted: accepted.map((item) => ({ property_id: item.propertyId, portal_key: item.portalId, enabled: item.enabled, promoted: item.promoted ?? null })),
    _skipped: skipped.map(({ item, message }) => ({ property_id: item.propertyId, portal_key: item.portalId, enabled: item.enabled, promoted: item.promoted ?? null, message })),
  });
  const job = started as { job_id?: string } | null;
  if (error || !job?.job_id) throw new Error("Jobul de publicare nu a putut fi creat.");
  return { jobId: job.job_id, queued: accepted.length, accepted, skipped };
}
