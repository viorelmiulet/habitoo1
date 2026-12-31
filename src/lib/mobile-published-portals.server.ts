import { publishedPortalNames } from "@/lib/mobile-published-portals";

/**
 * MP1: portalurile publicate pentru câteva anunțuri ale unei agenții, într-un singur lot, din aceeași
 * sursă ca site-ul (`computeOrgPortalStates`). Apelantul trimite numai anunțuri citite deja cu drepturile
 * utilizatorului; citirea rămâne limitată la agenția dată.
 */
export async function loadPublishedPortals(organizationId: string, propertyIds: readonly string[]): Promise<Map<string, string[]>> {
  if (propertyIds.length === 0) return new Map();
  const { computeOrgPortalStates } = await import("@/lib/portals.functions");
  const states = await computeOrgPortalStates(organizationId, { propertyIds: [...propertyIds] });
  return new Map([...states].map(([id, cells]) => [id, publishedPortalNames(cells)]));
}
