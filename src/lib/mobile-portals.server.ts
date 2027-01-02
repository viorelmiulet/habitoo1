import type { PortalSlotFigures } from "@/lib/portals/portal-tick";

export type MobilePortalContext = {
  /** Portalurile cu publicare programată. */
  scheduled: Set<string>;
  /** Momentul fiecărei programări (MB3). */
  scheduledAt: Map<string, string>;
  /** Portalurile cu o operațiune în coadă sau în lucru pe acest anunț. */
  busy: Set<string>;
  /** Portalurile a căror ultimă operațiune din jurnal a eșuat. */
  latestFailed: Set<string>;
  /** Locurile proprii ale agentului responsabil, doar pe portalurile cu limită. */
  slots: Map<string, PortalSlotFigures>;
};

/**
 * Ce citește fila Publicare de pe site pe lângă matricea de portaluri: programări, operațiuni în curs,
 * ultima operațiune și locurile agentului. Se cheamă numai după verificarea accesului la anunț.
 */
export async function loadMobilePortalContext(input: { organizationId: string; propertyId: string; userId: string }): Promise<MobilePortalContext> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { organizationId, propertyId, userId } = input;
  const [schedules, jobs, journal, property] = await Promise.all([
    supabaseAdmin.from("portal_publish_schedules").select("portal_key, scheduled_at").eq("organization_id", organizationId).eq("property_id", propertyId).eq("status", "scheduled"),
    supabaseAdmin.from("portal_publish_jobs").select("portal_key").eq("organization_id", organizationId).eq("property_id", propertyId).in("status", ["queued", "running"]),
    supabaseAdmin.from("portal_operation_logs").select("portal, success").eq("organization_id", organizationId).eq("property_id", propertyId).order("created_at", { ascending: false }).limit(8),
    supabaseAdmin.from("properties").select("assigned_to").eq("organization_id", organizationId).eq("id", propertyId).maybeSingle(),
  ]);

  const latestFailed = new Set<string>();
  const seen = new Set<string>();
  for (const row of journal.data ?? []) {
    if (seen.has(row.portal)) continue;
    seen.add(row.portal);
    if (row.success === false) latestFailed.add(row.portal);
  }

  // Ca pe site: cifrele apar doar agentului responsabil de anunț, iar Imobiliare.ro își decide singur capacitatea.
  const slots = new Map<string, PortalSlotFigures>();
  if (property.data?.assigned_to === userId) {
    const [limits, allocations] = await Promise.all([
      supabaseAdmin.from("portal_slot_limits").select("portal_key, total_slots").eq("organization_id", organizationId),
      supabaseAdmin.from("portal_slot_allocations").select("portal_key").eq("organization_id", organizationId).eq("user_id", userId),
    ]);
    const limited = new Set<string>();
    for (const row of (limits.data ?? []) as { portal_key: string; total_slots: number | null }[]) if (row.total_slots !== null) limited.add(row.portal_key);
    for (const row of (allocations.data ?? []) as { portal_key: string }[]) limited.add(row.portal_key);
    limited.delete("imobiliare_ro");
    if (limited.size > 0) {
      const { loadMyPortalSlot } = await import("@/lib/portals/slots.server");
      await Promise.all(
        [...limited].map(async (portalKey) => {
          const mine = await loadMyPortalSlot(supabaseAdmin, { organizationId, userId, portalKey });
          slots.set(portalKey, { allocated: mine.allocated, used: mine.used, remaining: mine.remaining, agencyExhausted: mine.agencyExhausted });
        }),
      );
    }
  }

  return {
    scheduled: new Set((schedules.data ?? []).map((row) => row.portal_key)),
    scheduledAt: new Map((schedules.data ?? []).map((row) => [row.portal_key, row.scheduled_at as string])),
    busy: new Set((jobs.data ?? []).map((row) => row.portal_key)),
    latestFailed,
    slots,
  };
}

type ExtrasCaller = { supabase: unknown; userId: string; organizationId: string; agentOnly: boolean; propertyId: string };

/**
 * Catalog Facebook, site-ul agenției și Colaborare Habitoo, citite prin aceleași funcții ca fila Publicare de pe site.
 * Se cheamă numai după verificarea accesului la anunț; un card care nu se poate citi lipsește, restul rămân.
 */
export async function loadMobileExtrasState(caller: ExtrasCaller, canManage: boolean): Promise<import("@/lib/mobile-publishing-extras").MobileExtrasState> {
  const { organizationId, agentOnly, propertyId, userId, supabase } = caller;
  const quiet = <T,>(read: Promise<T>): Promise<T | null> => read.catch(() => null);
  const [facebook, site, collaboration, imported] = await Promise.all([
    quiet(import("@/lib/facebook-catalog-listings.functions").then((module) => module.readPropertyFacebookCatalog({ organizationId, agentOnly }, propertyId))),
    quiet(import("@/lib/agency-site.functions").then((module) => module.readPropertyAgencySite(organizationId, propertyId))),
    quiet(import("@/lib/collaboration.functions").then((module) => module.readPropertyCollaboration({ supabase, userId }, propertyId))),
    quiet(
      import("@/integrations/supabase/client.server").then(async ({ supabaseAdmin }) => {
        const { data, error } = await supabaseAdmin.from("properties").select("collaboration_imported").eq("organization_id", organizationId).eq("id", propertyId).maybeSingle();
        if (error || !data) throw new Error("Anunțul nu a putut fi citit.");
        return data.collaboration_imported === true;
      }),
    ),
  ]);
  return {
    facebook,
    site,
    // Fără răspuns despre import, cardul lipsește: bifa nu se oferă pe un anunț care poate fi importat.
    collaboration: collaboration && imported !== null ? { ...collaboration, imported } : null,
    canManage,
  };
}

/** Salvarea fiecărui card, prin aceleași funcții de server ca pe site, cu verificările și jurnalul lor. */
export function mobileExtraSavers(caller: ExtrasCaller): import("@/lib/mobile-publishing-extras").MobileExtraSavers {
  const { organizationId, agentOnly, propertyId, userId, supabase } = caller;
  return {
    facebook_catalog: async (enabled) => {
      const module = await import("@/lib/facebook-catalog-listings.functions");
      if (!(await module.facebookCatalogEditAllowed({ organizationId, agentOnly }))) throw new Error(module.FACEBOOK_CATALOG_MANAGER_ONLY);
      await module.writePropertyFacebookCatalog({ organizationId, propertyId, enabled, actorId: userId });
    },
    agency_site: async (enabled) => {
      const module = await import("@/lib/agency-site.functions");
      const out = await module.writePropertyAgencySite({ organizationId, propertyId, enabled, actorId: userId });
      if (out === "inactive") throw new Error(module.AGENCY_SITE_INACTIVE);
    },
    habitoo_collaboration: async (enabled) => {
      const module = await import("@/lib/collaboration.functions");
      // Telefonul nu editează comisionul și condițiile: cele salvate rămân neatinse.
      await module.writePropertyCollaboration({ supabase, userId }, { propertyId, enabled, keepDetails: true });
    },
  };
}
