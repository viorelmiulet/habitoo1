import { isTimeoutLikeFailure, isTimeoutRetryPortal } from "./transient-failure";

export type BulkCellValue = { enabled: boolean; promoted: boolean };
export type BulkDraft = BulkCellValue & { propertyId: string; portalId: string };

export function bulkDraftKey(propertyId: string, portalId: string): string {
  return `${propertyId}|${portalId}`;
}

export function reconcileBulkDraft(
  drafts: Record<string, BulkDraft>,
  initial: BulkCellValue,
  next: BulkDraft,
): Record<string, BulkDraft> {
  const normalized = { ...next, promoted: next.enabled && next.promoted };
  const key = bulkDraftKey(next.propertyId, next.portalId);
  if (normalized.enabled === initial.enabled && normalized.promoted === initial.promoted) {
    const copy = { ...drafts };
    delete copy[key];
    return copy;
  }
  return { ...drafts, [key]: normalized };
}

export function toggleBulkPage(input: {
  drafts: Record<string, BulkDraft>;
  portalId: string;
  cells: { propertyId: string; enabled: boolean; promoted: boolean; eligible: boolean }[];
}): Record<string, BulkDraft> {
  const eligible = input.cells.filter((cell) => cell.eligible);
  const allEnabled = eligible.length > 0 && eligible.every((cell) =>
    input.drafts[bulkDraftKey(cell.propertyId, input.portalId)]?.enabled ?? cell.enabled,
  );
  let next = input.drafts;
  for (const cell of eligible) {
    next = reconcileBulkDraft(next, cell, {
      propertyId: cell.propertyId,
      portalId: input.portalId,
      enabled: !allEnabled,
      promoted: !allEnabled && cell.promoted,
    });
  }
  return next;
}

export function bulkSlotProjection(
  used: number,
  portalId: string,
  drafts: Record<string, BulkDraft>,
  initialByKey: Record<string, BulkCellValue>,
): number {
  return Object.values(drafts).filter((draft) => draft.portalId === portalId).reduce((total, draft) => {
    const initial = initialByKey[bulkDraftKey(draft.propertyId, draft.portalId)];
    if (!initial || initial.enabled === draft.enabled) return total;
    return total + (draft.enabled ? 1 : -1);
  }, used);
}

export function bulkLimitExceeded(used: number, limit: number | null, projected: number): boolean {
  return limit !== null && projected > limit && projected > used;
}

/**
 * Eroare temporară care merită reîncercată. Timeout-urile și erorile de rețea
 * (`TIMEOUT`, `NETWORK_ERROR`, „nu a răspuns în timp util”) se reîncearcă doar
 * la portalurile idempotente (`TIMEOUT_RETRY_PORTALS`); fără `portalId` nu.
 */
export function isRetryablePortalBulkError(input: {
  code?: string | null;
  httpStatus?: number | null;
  message?: string | null;
  portalId?: string | null;
}): boolean {
  if (isTimeoutLikeFailure(input)) return isTimeoutRetryPortal(input.portalId);
  if (input.code === "RATE_LIMIT" || input.httpStatus === 429 || (input.httpStatus ?? 0) >= 500) return true;
  return /temporar|temporarily|\b5\d\d\b/i.test(input.message ?? "");
}

export type BulkSelectionPreview = {
  changed: number;
  skipped: number;
  before: number;
  after: number;
};

/** Previzualizarea deterministă folosită de acțiunile portal din bara de selecție. */
export function previewBulkSelection(input: {
  enabled: boolean;
  used: number;
  selected: { enabled: boolean }[];
}): BulkSelectionPreview {
  const changed = input.selected.filter((item) => item.enabled !== input.enabled).length;
  return {
    changed,
    skipped: input.selected.length - changed,
    before: input.used,
    after: Math.max(0, input.used + changed * (input.enabled ? 1 : -1)),
  };
}

/** PB1: câte perechi anunț–portal ține cel mult un lot; workerul numără elementele unui lot dintr-o singură citire. */
export const PORTAL_BULK_LOT_SIZE = 500;

/**
 * PB1: împarte o acțiune mare în loturi de cel mult `size` perechi, fără să rupă un anunț între două loturi
 * (workerul lucrează anunț cu anunț). Ordinea se păstrează și nicio pereche nu se pierde.
 */
export function splitBulkLots<T extends { propertyId: string }>(entries: readonly T[], size = PORTAL_BULK_LOT_SIZE): T[][] {
  const groups = new Map<string, T[]>();
  for (const entry of entries) groups.set(entry.propertyId, [...(groups.get(entry.propertyId) ?? []), entry]);
  const lots: T[][] = [];
  let current: T[] = [];
  for (const group of groups.values()) {
    for (let at = 0; at < group.length; at += size) {
      const part = group.slice(at, at + size);
      if (current.length > 0 && current.length + part.length > size) { lots.push(current); current = []; }
      current.push(...part);
    }
  }
  if (current.length > 0) lots.push(current);
  return lots;
}

export const bulkPairKey = (propertyId: string, portalId: string): string => `${propertyId}|${portalId}`;

/**
 * PB1: ce are de făcut serverul pentru o selecție de anunțuri și portaluri, din starea recitită din baza de date.
 * `enabledPairs` = perechile bifate acum; `pendingPairs` = perechile care au deja aceeași cerere în coadă.
 */
export function planBulkSelection(input: {
  propertyIds: readonly string[];
  portals: readonly { portalId: string; promoted?: boolean | null | undefined }[];
  enabled: boolean;
  enabledPairs: ReadonlySet<string>;
  pendingPairs?: ReadonlySet<string>;
  /** PB2: perechile cu o cerere opusă încă în coadă; pleacă oricum, ca cererea nouă să o înlocuiască pe cea veche. */
  opposingPairs?: ReadonlySet<string>;
}): { items: { propertyId: string; portalId: string; enabled: boolean; promoted: boolean }[]; already: number; pending: number } {
  const items: { propertyId: string; portalId: string; enabled: boolean; promoted: boolean }[] = [];
  let already = 0;
  let pending = 0;
  for (const propertyId of new Set(input.propertyIds)) {
    for (const portal of new Map(input.portals.map((entry) => [entry.portalId, entry])).values()) {
      const key = bulkPairKey(propertyId, portal.portalId);
      if (input.opposingPairs?.has(key)) items.push({ propertyId, portalId: portal.portalId, enabled: input.enabled, promoted: input.enabled && portal.promoted === true });
      else if (input.enabledPairs.has(key) === input.enabled) already += 1;
      else if (input.pendingPairs?.has(key)) pending += 1;
      else items.push({ propertyId, portalId: portal.portalId, enabled: input.enabled, promoted: input.enabled && portal.promoted === true });
    }
  }
  return { items, already, pending };
}
