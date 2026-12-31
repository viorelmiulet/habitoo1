import { publishedPortalNames } from "@/lib/mobile-published-portals";

/**
 * MP1: portalurile publicate pentru câteva anunțuri ale unei agenții, într-un singur lot, din aceeași
 * sursă ca site-ul (`computeOrgPortalStates`). Apelantul trimite numai anunțuri citite deja cu drepturile
 * utilizatorului; citirea rămâne limitată la agenția dată.
 */
export async function loadPublishedPortals(organizationId: string, propertyIds: readonly string[]): Promise<Map<string, string[]>> {
  if (propertyIds.length === 0) return new Map();
  const { computeOrgPortalStates } = await import("@/lib/portals.functions");
  const { withCompletePortalCatalog } = await import("@/lib/portal-catalog.server");
  // Operațiile telefonului nu primesc singure portalurile adăugate din SuperAdmin; fără ele DealAlert și cauta.ro lipsesc.
  // Numele se iau tot aici, cât lista completă este pusă: altfel un portal adăugat din SuperAdmin ar apărea cu identificatorul lui.
  return withCompletePortalCatalog(async () => {
    const states = await computeOrgPortalStates(organizationId, { propertyIds: [...propertyIds] });
    return new Map([...states].map(([id, cells]) => [id, publishedPortalNames(cells)]));
  });
}
