// FB1: bifa și eligibilitatea din Catalog Facebook pentru anunțurile din pagină,
// citite doar când e deschisă publicarea în bloc.
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { chunk } from "@/lib/list-page-size";
import type { PropertyPortalCell } from "@/lib/portals.functions";
import { withCatalogCells, type CatalogCellState } from "@/lib/portals/bulk-catalog";
import { getFacebookCatalogBulkCells } from "@/lib/portals/bulk.functions";

export function useFacebookCatalogBulk(input: {
  propertyIds: string[];
  organizationId: string | undefined;
  enabled: boolean;
  cellsFor: (propertyId: string) => PropertyPortalCell[];
}) {
  const load = useServerFn(getFacebookCatalogBulkCells);
  const ids = [...input.propertyIds].sort();
  const query = useQuery({
    // Sub cheia matricei: se reîncarcă odată cu ea la terminarea lotului.
    queryKey: ["property-portals-matrix", "facebook-catalog", input.organizationId, ids],
    enabled: input.enabled && Boolean(input.organizationId) && ids.length > 0,
    queryFn: async () => {
      const parts = await Promise.all(chunk(ids, 50).map((part) => load({ data: { organizationId: input.organizationId, propertyIds: part } })));
      return parts.reduce<Record<string, CatalogCellState>>((all, part) => ({ ...all, ...part.cells }), {});
    },
  });
  return { cellsFor: withCatalogCells(input.cellsFor, query.data) };
}
