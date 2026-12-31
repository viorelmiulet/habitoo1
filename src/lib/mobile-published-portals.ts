import { portalStateBucket, type PortalSelectionState } from "@/lib/portals/portal-state";
import { portalDisplayName, type PortalId } from "@/lib/portals/registry";

export type PortalStateCell = { portalId: string; state: PortalSelectionState };

/**
 * MP1: portalurile pe care anunțul este publicat, cu regula site-ului: starea calculată de site
 * (`deriveState` + `applyPortalFeedback`) cade în grupa „Publicate” (`published` sau `in_feed`).
 * Numele sunt cele afișate pe site, fără dubluri, în ordine alfabetică.
 */
export function publishedPortalNames(cells: readonly PortalStateCell[]): string[] {
  const names = new Set<string>();
  for (const cell of cells) {
    if (portalStateBucket(cell.state) !== "published") continue;
    names.add(portalDisplayName(cell.portalId as PortalId) || cell.portalId);
  }
  return [...names].sort((a, b) => a.localeCompare(b, "ro"));
}
