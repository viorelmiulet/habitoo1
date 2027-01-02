/**
 * PB2: progresul unei publicări sau retrageri în grup, așa cum îl vede cel care a pornit-o.
 * Texte și calcule pure, folosite de butoanele și fereastra din `PortalBulkProgress` și de testele lor.
 */
import { isDeactivatedWithdrawFailure } from "@/lib/portals/deactivated-withdraw";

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
  /** RG2: retrageri eșuate numai pentru că portalul era dezactivat; se pot reîncerca din fereastră. */
  retryable?: number;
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
    const retryable = direction.enabled ? 0 : portals.reduce((sum, row) => sum + row.reasons.filter((reason) => reason.kind === "failed" && isDeactivatedWithdrawFailure(reason.message)).reduce((n, reason) => n + reason.count, 0), 0);
    return { enabled: direction.enabled, total: Number(direction.total), finished: Number(direction.total) - pending, started: direction.started === true, active: pending > 0, portals, retryable };
  }).sort((a, b) => Number(a.enabled) - Number(b.enabled));
  return { latest: raw?.latest ?? null, actions };
}

/* RG1: progresul arătat ca la republicare, pe un buton lângă „Republică anunțurile” și într-o fereastră. */
export type BulkKind = "publish" | "withdraw";
/** Ce a ascuns utilizatorul: `since` se trimite serverului, `hidden` ține rezultatul închis cât celălalt încă rulează. */
export type BulkDismissal = { since: string | null; hidden: Partial<Record<BulkKind, string>> };

export const bulkKind = (action: Pick<BulkProgressAction, "enabled">): BulkKind => (action.enabled ? "publish" : "withdraw");
const noun = (action: Pick<BulkProgressAction, "enabled">) => (action.enabled ? "Publicare" : "Retragere");

/** Numărătoarea pe perechi anunț–portal, ca la republicare. */
export function bulkCounts(action: Pick<BulkProgressAction, "portals">) {
  const sum = (pick: (portal: BulkProgressPortal) => number) => action.portals.reduce((total, portal) => total + pick(portal), 0);
  const ok = sum((p) => p.ok), failed = sum((p) => p.failed), skipped = sum((p) => p.skipped), pending = sum((p) => p.pending);
  return { ok, failed, skipped, pending, done: ok + failed + skipped, total: ok + failed + skipped + pending };
}

export const bulkWindowTitle = (action: Pick<BulkProgressAction, "enabled">) => `${noun(action)} în grup`;
/** „Retragere 9/99” */
export function bulkButtonLabel(action: Pick<BulkProgressAction, "enabled" | "portals">): string {
  const counts = bulkCounts(action);
  return `${noun(action)} ${counts.done}/${counts.total}`;
}
/** „Retragere în curs…” sau „Retragere terminată” */
export const bulkStatusTitle = (action: Pick<BulkProgressAction, "enabled" | "active">) =>
  `${noun(action)} ${action.active ? "în curs…" : "terminată"}`;
/** „X reușite · Y erori · Z în așteptare (din N)” */
export function bulkSummaryLine(action: Pick<BulkProgressAction, "portals">): string {
  const counts = bulkCounts(action);
  return `${counts.ok} reușite · ${counts.failed} erori${counts.skipped ? ` · ${counts.skipped} sărite` : ""}${counts.pending ? ` · ${counts.pending} în așteptare` : ""} (din ${counts.total})`;
}
/** Mesajul scurt de la final: „Retragere terminată: X reușite, Y erori” */
export function bulkDoneText(action: Pick<BulkProgressAction, "enabled" | "portals">): string {
  const counts = bulkCounts(action);
  return `${noun(action)} terminată: ${counts.ok} reușite, ${counts.failed} erori`;
}
/** Se schimbă la orice lucrare nouă pe aceeași direcție. */
export const bulkSignature = (action: Pick<BulkProgressAction, "portals">) => String(bulkCounts(action).total);

/** Acțiunile care au buton: cele neînchise. O lucrare nouă pe aceeași direcție aduce butonul înapoi. */
export function visibleBulkActions(activity: BulkProgressActivity | null | undefined, dismissal: BulkDismissal | null | undefined): BulkProgressAction[] {
  return (activity?.actions ?? []).filter((action) => bulkCounts(action).total > 0 && dismissal?.hidden[bulkKind(action)] !== bulkSignature(action));
}

/** Închiderea unui rezultat: dacă nu mai rămâne altul pe ecran, serverul primește momentul; altfel se ascunde numai acesta. */
export function dismissBulkAction(dismissal: BulkDismissal, activity: BulkProgressActivity, kind: BulkKind, now: string): BulkDismissal {
  const target = activity.actions.find((action) => bulkKind(action) === kind);
  if (!target) return dismissal;
  const others = visibleBulkActions(activity, dismissal).filter((action) => bulkKind(action) !== kind);
  if (others.length === 0) return { since: activity.latest ?? now, hidden: {} };
  return { since: dismissal.since, hidden: { ...dismissal.hidden, [kind]: bulkSignature(target) } };
}

/** Acțiunile terminate al căror mesaj final nu a fost încă arătat în acest browser. */
export function bulkDoneToReport(activity: BulkProgressActivity, dismissal: BulkDismissal, reported: Partial<Record<BulkKind, string>>) {
  return activity.actions
    .filter((action) => !action.active && bulkCounts(action).total > 0)
    .map((action) => ({ action, kind: bulkKind(action), mark: `${dismissal.since ?? ""}|${bulkSignature(action)}` }))
    .filter((entry) => reported[entry.kind] !== entry.mark);
}
