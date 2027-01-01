/**
 * PB2: progresul unei publicări sau retrageri în grup, așa cum îl vede cel care a pornit-o.
 * Texte și calcule pure, folosite de panoul din `PortalBulkProgress` și de testele lui.
 */
export type BulkProgressReason = { kind: "failed" | "skipped"; message: string; count: number };
export type BulkProgressPortal = {
  portalId: string; name: string; ok: number; failed: number; skipped: number; pending: number;
  reasons: BulkProgressReason[];
};
export type BulkProgressAction = {
  /** `true` = publicare, `false` = retragere. */
  enabled: boolean;
  /** Anunțuri din acțiune și câte nu mai au nimic în așteptare. */
  total: number;
  finished: number;
  /** Lucrătorul a ajuns la cel puțin un anunț. */
  started: boolean;
  active: boolean;
  portals: BulkProgressPortal[];
};
export type BulkProgressActivity = { latest: string | null; actions: BulkProgressAction[] };

export const BULK_PROGRESS_WAITING = "În așteptare";
export const BULK_PROGRESS_NO_REASON = "Fără motiv primit de la portal.";
/** Cât timp rămâne vizibil un rezultat neînchis. */
export const BULK_PROGRESS_WINDOW_MS = 24 * 60 * 60 * 1000;

const word = (enabled: boolean, count: number) => (enabled ? (count === 1 ? "publicat" : "publicate") : count === 1 ? "retras" : "retrase");

export function bulkProgressTitle(action: Pick<BulkProgressAction, "enabled" | "active">): string {
  if (action.active) return action.enabled ? "Publicare pe portaluri" : "Retragere de pe portaluri";
  return action.enabled ? "Publicare terminată" : "Retragere terminată";
}

/** „În așteptare”, apoi „42 din 102 retrase”. */
export function bulkProgressLine(action: Pick<BulkProgressAction, "enabled" | "total" | "finished" | "started" | "active">): string {
  if (action.active && !action.started && action.finished === 0) return BULK_PROGRESS_WAITING;
  return `${action.finished} din ${action.total} ${word(action.enabled, action.total)}`;
}

/** Rezultatul unui portal: „Imobli: 93 retrase, 2 eșuate”. */
export function bulkPortalLine(portal: BulkProgressPortal, enabled: boolean): string {
  const parts = [
    portal.ok > 0 || (portal.failed === 0 && portal.skipped === 0 && portal.pending === 0) ? `${portal.ok} ${word(enabled, portal.ok)}` : null,
    portal.pending > 0 ? `${portal.pending} în așteptare` : null,
    portal.failed > 0 ? `${portal.failed} ${portal.failed === 1 ? "eșuat" : "eșuate"}` : null,
    portal.skipped > 0 ? `${portal.skipped} ${portal.skipped === 1 ? "sărit" : "sărite"}` : null,
  ].filter(Boolean);
  return `${portal.name}: ${parts.join(", ")}`;
}

export const bulkReasonLine = (reason: BulkProgressReason): string =>
  `${reason.count} ${reason.kind === "failed" ? (reason.count === 1 ? "eșuat" : "eșuate") : reason.count === 1 ? "sărit" : "sărite"}: ${reason.message.trim() || BULK_PROGRESS_NO_REASON}`;

type RawActivity = {
  latest?: string | null;
  directions?: { enabled: boolean; total: number; pending: number; started: boolean | null }[];
  portals?: { enabled: boolean; portal_key: string; ok: number; failed: number; skipped: number; pending: number }[];
  reasons?: { enabled: boolean; portal_key: string; status: string; message: string; count: number }[];
};

/** Din rezultatul `portal_bulk_activity` în forma panoului; portalurile cu probleme apar primele. */
export function buildBulkActivity(raw: RawActivity | null | undefined, nameOf: (portalId: string) => string): BulkProgressActivity {
  const actions = (raw?.directions ?? []).map((direction): BulkProgressAction => {
    const portals = (raw?.portals ?? []).filter((row) => row.enabled === direction.enabled).map((row): BulkProgressPortal => ({
      portalId: row.portal_key, name: nameOf(row.portal_key),
      ok: Number(row.ok), failed: Number(row.failed), skipped: Number(row.skipped), pending: Number(row.pending),
      reasons: (raw?.reasons ?? []).filter((reason) => reason.enabled === direction.enabled && reason.portal_key === row.portal_key)
        .map((reason) => ({ kind: reason.status === "failed" ? "failed" as const : "skipped" as const, message: reason.message ?? "", count: Number(reason.count) }))
        .sort((a, b) => (a.kind === b.kind ? b.count - a.count : a.kind === "failed" ? -1 : 1)),
    })).sort((a, b) => (b.failed - a.failed) || (b.skipped - a.skipped) || a.name.localeCompare(b.name, "ro"));
    const pending = Number(direction.pending);
    return { enabled: direction.enabled, total: Number(direction.total), finished: Number(direction.total) - pending, started: direction.started === true, active: pending > 0, portals };
  }).sort((a, b) => Number(a.enabled) - Number(b.enabled));
  return { latest: raw?.latest ?? null, actions };
}
