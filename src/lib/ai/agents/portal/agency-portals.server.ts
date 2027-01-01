/**
 * HP3 — portalurile agenției, cum le vede Habi: cele activate de agenție (`portal_connections.activated`) care există
 * în lista de portaluri a cererii, cu numele lor afișat. Lista cuprinde și portalurile adăugate din SuperAdmin, pe
 * care le primește orice cerere a lui Habi de la `withRequestPortalCatalog` (`src/start.ts`).
 *
 * Un portal activat care lipsește din lista cererii, dar există printre cele adăugate din SuperAdmin, este `unreadable`:
 * Habi spune că nu i-a putut citi starea, niciodată că nu este activat. O citire eșuată este eroare, nu „niciun portal”.
 */
import type { PortalName } from "./actions";

export type AgencyPortals = {
  /** Activate și folosibile, în ordinea numelui. */
  active: PortalName[];
  /** Activate, dar încă indisponibile pentru publicare. */
  soon: PortalName[];
  /** Activate, dar absente din lista de portaluri a cererii. */
  unreadable: PortalName[];
};

export class AgencyPortalsUnreadable extends Error {}

const byName = (a: PortalName, b: PortalName) => a.name.localeCompare(b.name, "ro");

export async function loadAgencyPortals(organizationId: string): Promise<AgencyPortals> {
  const [{ supabaseAdmin }, { PORTALS, isPortalCovered, portalDisplayName }] = await Promise.all([import("@/integrations/supabase/client.server"), import("@/lib/portals/registry")]);
  const { data, error } = await supabaseAdmin.from("portal_connections").select("portal, activated").eq("organization_id", organizationId);
  if (error) throw new AgencyPortalsUnreadable();
  const activated = new Set(((data ?? []) as { portal: string; activated: boolean | null }[]).filter((row) => row.activated === true).map((row) => row.portal));
  const known = PORTALS.filter((portal) => activated.has(portal.id) && !isPortalCovered(portal.id));
  const named = (list: typeof known) => list.map((portal) => ({ id: portal.id, name: portalDisplayName(portal.id) })).sort(byName);

  const knownIds = new Set(PORTALS.map((portal) => portal.id as string));
  const absent = [...activated].filter((id) => !knownIds.has(id));
  let unreadable: PortalName[] = [];
  if (absent.length > 0) {
    // Un identificator care nu mai este nicăieri (integrare scoasă) nu este un portal al agenției.
    const { dynamicRegistryDefinitions } = await import("@/lib/dynamic-feed-portals.server");
    const added = await dynamicRegistryDefinitions({ agency: true }).catch(() => null);
    unreadable = added === null
      ? absent.map((id) => ({ id, name: id }))
      : added.filter((portal) => absent.includes(portal.id)).map((portal) => ({ id: portal.id as string, name: portal.display_name }));
    if (unreadable.length > 0) console.error("[habi-portal] portal catalogue incomplete for this request", unreadable.length);
  }
  return {
    active: named(known.filter((portal) => portal.status === "available")),
    soon: named(known.filter((portal) => portal.status !== "available")),
    unreadable: unreadable.sort(byName),
  };
}
