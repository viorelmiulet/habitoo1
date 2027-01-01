// FB1: Catalog Facebook în publicarea în bloc. Reguli pure, comune dialogului,
// vederii de publicare, pornirii lotului și workerului. Catalogul nu are locuri,
// promovare sau lucrări de portal: bifa se scrie doar prin setFacebookCatalogEnabled.
import {
  FACEBOOK_CATALOG_PORTAL_KEY,
  FACEBOOK_LISTING_REASON_LABEL,
  type FacebookListingReason,
} from "@/lib/facebook-catalog-status";
import type { PropertyPortalCell } from "@/lib/portals.functions";

export const BULK_CATALOG_NAME = "Catalog Facebook";
export const BULK_CATALOG_NOT_CONNECTED = "Catalog Facebook nu este conectat pentru agenție.";
export const BULK_CATALOG_NO_PROMOTION = "Catalog Facebook nu are promovare.";
export const BULK_CATALOG_ALREADY_IN = "Anunțul este deja în Catalog Facebook.";
export const BULK_CATALOG_ALREADY_OUT = "Anunțul nu este în Catalog Facebook.";
export const BULK_CATALOG_ADDED = "Adăugat în Catalog Facebook.";
export const BULK_CATALOG_REMOVED = "Scos din Catalog Facebook.";
export const BULK_CATALOG_NOT_FOUND = "Proprietatea nu a fost găsită.";
export const BULK_CATALOG_TEMPORARY = "Catalog Facebook este temporar indisponibil.";

export function isCatalogPortal(portalId: string): boolean {
  return portalId === FACEBOOK_CATALOG_PORTAL_KEY;
}

export function catalogIneligibleMessage(reason: FacebookListingReason): string {
  return `Neeligibil pentru Catalog Facebook: ${FACEBOOK_LISTING_REASON_LABEL[reason]}.`;
}

export function splitBulkItems<T extends { portalId: string }>(items: T[]): { catalog: T[]; portals: T[] } {
  return {
    catalog: items.filter((item) => isCatalogPortal(item.portalId)),
    portals: items.filter((item) => !isCatalogPortal(item.portalId)),
  };
}

export type CatalogBulkItem = { propertyId: string; portalId: string; enabled: boolean; promoted?: boolean | null | undefined };

/** Ce intră în lot și ce se omite, cu motiv. Nu scrie nimic. */
export function planCatalogBulk<T extends CatalogBulkItem>(input: {
  items: T[];
  connected: boolean;
  canEdit: boolean;
  deniedMessage: string;
  /** Anunțurile neșterse ale agenției. */
  known: Set<string>;
  /** Anunțurile pe care le poate schimba apelantul; null = toate ale agenției. */
  owned: Set<string> | null;
  notOwnedMessage: string;
  enabledIds: Set<string>;
  reasons: Map<string, FacebookListingReason | null>;
}): { accepted: T[]; skipped: { item: T; message: string }[] } {
  const accepted: T[] = [];
  const skipped: { item: T; message: string }[] = [];
  for (const item of input.items) {
    const skip = (message: string) => skipped.push({ item, message });
    if (!input.connected) skip(BULK_CATALOG_NOT_CONNECTED);
    else if (!input.canEdit) skip(input.deniedMessage);
    else if (item.promoted === true) skip(BULK_CATALOG_NO_PROMOTION);
    else if (!input.known.has(item.propertyId)) skip(BULK_CATALOG_NOT_FOUND);
    else if (input.owned && !input.owned.has(item.propertyId)) skip(input.notOwnedMessage);
    else if (input.enabledIds.has(item.propertyId) === item.enabled) skip(item.enabled ? BULK_CATALOG_ALREADY_IN : BULK_CATALOG_ALREADY_OUT);
    else {
      // Retragerea nu depinde de eligibilitate.
      const reason = item.enabled ? (input.reasons.get(item.propertyId) ?? null) : null;
      if (reason) skip(catalogIneligibleMessage(reason));
      else accepted.push(item);
    }
  }
  return { accepted, skipped };
}

type ApplyInput = {
  organizationId: string;
  actorId: string;
  propertyId: string;
  selections: { portalId: string; enabled: boolean; promoted?: boolean }[];
};
type ApplyOutcome = { portalId: string; ok: boolean; message: string | null; code?: string | null; httpStatus?: number | null; action?: string | null };

/** Workerul: portalurile merg pe fluxul lor, catalogul doar prin scrierea bifei. */
export async function applyBulkSelections(
  deps: {
    applyPortals: (input: ApplyInput) => Promise<ApplyOutcome[]>;
    catalogReason: (organizationId: string, propertyId: string) => Promise<FacebookListingReason | null>;
    setCatalog: (input: { organizationId: string; propertyId: string; enabled: boolean; actorId: string }) => Promise<number>;
  },
  input: ApplyInput,
): Promise<ApplyOutcome[]> {
  const { catalog, portals } = splitBulkItems(input.selections);
  const outcomes: ApplyOutcome[] = [];
  for (const selection of catalog) {
    try {
      const reason = selection.enabled ? await deps.catalogReason(input.organizationId, input.propertyId) : null;
      if (reason) {
        outcomes.push({ portalId: selection.portalId, ok: false, message: catalogIneligibleMessage(reason) });
        continue;
      }
      const changed = await deps.setCatalog({ organizationId: input.organizationId, propertyId: input.propertyId, enabled: selection.enabled, actorId: input.actorId });
      outcomes.push({
        portalId: selection.portalId,
        ok: true,
        message: changed > 0 ? (selection.enabled ? BULK_CATALOG_ADDED : BULK_CATALOG_REMOVED) : selection.enabled ? BULK_CATALOG_ALREADY_IN : BULK_CATALOG_ALREADY_OUT,
      });
    } catch {
      outcomes.push({ portalId: selection.portalId, ok: false, message: BULK_CATALOG_TEMPORARY });
    }
  }
  if (portals.length > 0) outcomes.push(...(await deps.applyPortals({ ...input, selections: portals })));
  return outcomes;
}

/** Celula folosită de dialog și de vederea de publicare; `blockReason` oprește doar bifarea. */
export type BulkPortalCell = PropertyPortalCell & { blockReason?: string | null };
export type CatalogCellState = { enabled: boolean; reason: FacebookListingReason | null };

export function catalogBulkCell(state: CatalogCellState): BulkPortalCell {
  const label = state.reason ? FACEBOOK_LISTING_REASON_LABEL[state.reason] : null;
  return {
    portalId: FACEBOOK_CATALOG_PORTAL_KEY,
    portalName: BULK_CATALOG_NAME,
    logo: "FB",
    availability: "available",
    selected: state.enabled,
    configured: true,
    listingStatus: state.enabled ? "in_feed" : "not_selected",
    state: state.enabled ? (label ? "error" : "in_feed") : "not_selected",
    pushSupported: false,
    lastSyncAt: null,
    lastError: state.enabled && label ? `Nu apare în catalog: ${label}.` : null,
    mediaWarning: null,
    externalId: null,
    publicUrl: null,
    publicWarning: null,
    offerLinks: [],
    olxLinks: [],
    promotionFlag: false,
    promoted: false,
    missingRequirements: [],
    unconfirmedUpdate: false,
    blockReason: label,
  };
}

/** Adaugă celula catalogului la celulele portalurilor; fără stare (alt agent, neîncărcat) nu apare. */
export function withCatalogCells(
  cellsFor: (propertyId: string) => PropertyPortalCell[],
  catalog: Record<string, CatalogCellState> | undefined,
): (propertyId: string) => BulkPortalCell[] {
  return (propertyId) => {
    const state = catalog?.[propertyId];
    return state ? [...cellsFor(propertyId), catalogBulkCell(state)] : cellsFor(propertyId);
  };
}

/** Poate fi bifat în bloc: fără motiv de excludere. Cel deja bifat rămâne oricând de debifat. */
export function bulkCellTickable(cell: Pick<BulkPortalCell, "selected" | "blockReason"> | undefined): boolean {
  return !cell?.blockReason || cell.selected === true;
}

/** Anunțurile care nu pot intra în catalog, grupate pe motiv. */
export function catalogIneligibleSummary(cells: (Pick<BulkPortalCell, "selected" | "blockReason"> | undefined)[]): { total: number; text: string } {
  const counts = new Map<string, number>();
  for (const cell of cells) {
    if (!cell || cell.selected || !cell.blockReason) continue;
    counts.set(cell.blockReason, (counts.get(cell.blockReason) ?? 0) + 1);
  }
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  return { total, text: [...counts].map(([label, count]) => `${label}: ${count}`).join(", ") };
}

/** Nota din mesajul final: anunțurile omise din catalog, cu motivele lor. */
export function bulkCatalogSkippedNote(items: { portal_key: string; status: string; message: string | null }[]): string | null {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (!isCatalogPortal(item.portal_key) || item.status !== "skipped") continue;
    const message = item.message ?? "Omis.";
    counts.set(message, (counts.get(message) ?? 0) + 1);
  }
  if (counts.size === 0) return null;
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  return `${BULK_CATALOG_NAME}: ${total} ${total === 1 ? "anunț omis" : "anunțuri omise"} — ${[...counts].map(([message, count]) => `${message} (${count})`).join(" ")}`;
}
