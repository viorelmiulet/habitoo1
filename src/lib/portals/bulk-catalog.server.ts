// FB1: citirile de server pentru Catalog Facebook în publicarea în bloc.
import { FACEBOOK_CATALOG_PORTAL_KEY, type FacebookListingReason } from "@/lib/facebook-catalog-status";

type AdminClient = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Catalogul apare în bloc doar cu feed conectat (token activ) și cu drept de modificare. */
export async function loadCatalogBulkAccess(
  admin: AdminClient,
  scope: { organizationId: string; agentOnly: boolean },
): Promise<{ connected: boolean; canEdit: boolean }> {
  const [{ data: tokens, error }, { facebookCatalogEditAllowed }] = await Promise.all([
    admin
      .from("site_feed_tokens")
      .select("id")
      .eq("organization_id", scope.organizationId)
      .in("scope", ["site", "facebook_catalog"])
      .is("revoked_at", null)
      .limit(1),
    import("@/lib/facebook-catalog-listings.functions"),
  ]);
  if (error) throw error;
  const connected = (tokens ?? []).length > 0;
  return { connected, canEdit: connected && (await facebookCatalogEditAllowed(scope)) };
}

/** Starea anunțurilor cerute: ale agenției, ale apelantului, bifate și motivul de excludere. */
export async function loadCatalogBulkState(
  admin: AdminClient,
  input: { organizationId: string; agentOnly: boolean; userId: string; propertyIds: string[]; eligibilityFor?: string[] },
): Promise<{
  known: Set<string>;
  owned: Set<string> | null;
  enabledIds: Set<string>;
  reasons: Map<string, FacebookListingReason | null>;
}> {
  const ids = [...new Set(input.propertyIds)];
  const known = new Set<string>();
  const owned = new Set<string>();
  const enabledIds = new Set<string>();
  for (const part of chunks(ids, 200)) {
    const [{ data: properties, error }, { data: ticks, error: tickError }] = await Promise.all([
      admin.from("properties").select("id, assigned_to").eq("organization_id", input.organizationId).is("deleted_at", null).in("id", part),
      admin.from("portal_publications").select("property_id").eq("organization_id", input.organizationId).eq("portal_key", FACEBOOK_CATALOG_PORTAL_KEY).eq("enabled", true).in("property_id", part),
    ]);
    if (error) throw error;
    if (tickError) throw tickError;
    for (const row of properties ?? []) {
      known.add(row.id);
      if (row.assigned_to === input.userId) owned.add(row.id);
    }
    for (const row of ticks ?? []) enabledIds.add(row.property_id);
  }
  const { facebookEligibility } = await import("@/lib/site-feed/facebook-catalog-optin.server");
  const reasons = new Map<string, FacebookListingReason | null>();
  const wanted = [...new Set(input.eligibilityFor ?? ids)].filter((id) => known.has(id));
  for (const part of chunks(wanted, 100)) {
    for (const [id, reason] of await facebookEligibility(admin, input.organizationId, part)) reasons.set(id, reason);
  }
  return { known, owned: input.agentOnly ? owned : null, enabledIds, reasons };
}
