/**
 * Regulile bifei unui portal și starea afișată pe cardul lui, într-un singur loc:
 * fila Publicare de pe site și aplicația de telefon le citesc de aici (browser-safe, fără I/O).
 */
import { publicationLabels } from "@/lib/partner-api/feedback";
import type { PropertyPortalCell } from "@/lib/portals.functions";

import { deselectedErrorHidden } from "./deselect-cleanup";
import { FEED_NOT_PICKED_LABEL, type FeedNotPicked } from "./feed-pickup";
import { HOUSERA_VIEW_LABEL, houseraPendingView } from "./housera/status-view";
import { portalCanPublish } from "./registry";
import { VREXA_INACTIVE_LABEL, vrexaPendingView } from "./vrexa/status-view";

/** Culoarea stării; aceleași valori ca `StatusPillState`. */
export type PortalPill = "published" | "pending" | "error" | "inactive";
export type PortalStateView = { label: string; pill: PortalPill };

export const PORTAL_STATE_VIEW: Record<PropertyPortalCell["state"], PortalStateView> = {
  coming_soon: { label: "Inactiv", pill: "inactive" },
  not_configured: { label: "Neconfigurat", pill: "inactive" },
  not_selected: { label: "Nepublicat", pill: "inactive" },
  selected: { label: "Selectat", pill: "pending" },
  syncing: { label: "Se sincronizează", pill: "pending" },
  needs_packet: { label: "Necesită pachet OLX", pill: "pending" },
  published: { label: "Publicat", pill: "published" },
  in_feed: { label: "Publicat", pill: "published" },
  error: { label: "Refuzat", pill: "error" },
  expired: { label: "Expirat", pill: "pending" },
  withdrawn: { label: "Nepublicat", pill: "inactive" },
};

/** Cifrele proprii ale agentului pe un portal (`loadMyPortalSlot`). */
export type PortalSlotFigures = { allocated: number | null; used: number; remaining: number | null; agencyExhausted: boolean };

/** Fără locuri libere: blochează doar bifarea unui portal nebifat; Imobiliare.ro își decide singur capacitatea. */
export function portalNoSlots(input: { portalId: string; value: boolean; selected: boolean; slot: PortalSlotFigures | null | undefined }): boolean {
  const { slot } = input;
  return input.portalId !== "imobiliare_ro" && !input.value && !input.selected && Boolean(slot && (slot.remaining === 0 || slot.agencyExhausted));
}

/** „X din Y sloturi”, doar când agentul are o alocare. */
export function portalSlotLine(slot: PortalSlotFigures | null | undefined): string | null {
  if (slot?.allocated === null || slot?.allocated === undefined) return null;
  return `${slot.used} din ${slot.allocated} sloturi${slot.agencyExhausted ? " — agenția nu mai are locuri libere." : ""}`;
}

export function portalNoSlotsMessage(slot: PortalSlotFigures | null | undefined): string {
  return slot?.agencyExhausted ? "Agenția nu mai are locuri libere." : "Nu mai ai locuri libere de publicare pe acest portal.";
}

export type PortalTickLock = "soon" | "read_only" | "no_right" | "unavailable" | "not_configured" | "scheduled" | "busy" | "no_slots" | "missing" | "contact";

/**
 * De ce bifa nu poate fi schimbată acum; null când poate.
 * Locurile, câmpurile lipsă și contactul blochează doar BIFAREA: un portal bifat sau publicat se poate debifa.
 */
export function portalTickLock(input: {
  portalId: string;
  availability: PropertyPortalCell["availability"];
  configured: boolean;
  /** Bifa salvată. */
  selected: boolean;
  /** Bifa de pe ecran (cu modificările nesalvate). */
  value: boolean;
  editing: boolean;
  canManage: boolean;
  slot: PortalSlotFigures | null | undefined;
  busy: boolean;
  /** Câte câmpuri cerute de portal lipsesc din anunț. */
  missing: number;
  scheduled: boolean;
  contactBlocked: boolean;
}): PortalTickLock | null {
  const untouched = !input.value && !input.selected;
  if (!portalCanPublish(input.portalId)) return "soon";
  if (!input.editing) return "read_only";
  if (!input.canManage) return "no_right";
  if (input.availability !== "available") return "unavailable";
  if (!input.configured) return "not_configured";
  if (input.scheduled) return "scheduled";
  if (input.busy) return "busy";
  if (portalNoSlots(input)) return "no_slots";
  if (input.missing > 0 && untouched) return "missing";
  if (input.contactBlocked && untouched) return "contact";
  return null;
}

/** BF1 — portal debifat de agent, încă publicat: retragerea pleacă abia la „Publică”. */
export const PORTAL_WITHDRAW_ON_PUBLISH = "Se retrage la următoarea apăsare pe „Publică”.";
export function portalWithdrawPending(input: { selected: boolean; value: boolean; state: PropertyPortalCell["state"] }): boolean {
  return input.selected && !input.value && (input.state === "published" || input.state === "in_feed");
}

/** Starea cardului unui portal: ce celulă se arată, dacă e o problemă și eticheta cu culoarea ei. */
export function portalCardState(input: {
  cell: PropertyPortalCell;
  /** Bifa de pe ecran. */
  value: boolean;
  busy: boolean;
  /** Ultima operațiune din jurnal pe acest portal a eșuat. */
  latestFailed: boolean;
  /** Vumsi: starea reală, citită separat. */
  vumsiView?: { label: string; pill: string } | null;
}) {
  const { cell: rawCell, value, busy } = input;
  const vumsiView = input.vumsiView ?? null;
  // Portal debifat: doar statusul, fără eroare/poze/Retrimite (excepție: retragere eșuată, anunț online).
  const hideDeselectedError = deselectedErrorHidden({ selected: rawCell.selected, checked: value, lastError: rawCell.lastError, externalId: rawCell.externalId });
  const cell: PropertyPortalCell = hideDeselectedError
    ? { ...rawCell, lastError: null, state: rawCell.state === "error" ? ("withdrawn" as const) : rawCell.state }
    : rawCell;
  const unconfirmed = cell.unconfirmedUpdate === true;
  const problem =
    !busy &&
    !unconfirmed &&
    cell.state !== "needs_packet" &&
    (cell.state === "error" || Boolean(cell.lastError) || (cell.availability === "available" && value && !cell.configured));
  const latestOperationFailed = !hideDeselectedError && input.latestFailed;
  const houseraPending = houseraPendingView(cell.portalId, cell.state, Boolean(cell.houseraDraftReason));
  // Portal pe feed care nu a mai citit indexul: doar când nimic altceva nu e de semnalat.
  const feedNotPicked: FeedNotPicked | null = cell.feedNotPicked && value && !busy && !problem && !unconfirmed && !latestOperationFailed ? cell.feedNotPicked : null;
  const vrexaPending = vrexaPendingView(cell.portalId, cell.state);
  const stateView: PortalStateView =
    feedNotPicked ? { label: FEED_NOT_PICKED_LABEL, pill: "pending" } :
    cell.storiaExpiredDeselected ? { label: "Expirat", pill: "inactive" } :
    cell.apiPublication ? { label: publicationLabels[cell.apiPublication.status], pill: cell.apiPublication.status === "published" ? "published" : cell.apiPublication.status === "rejected" ? "error" : cell.apiPublication.status === "pending_review" ? "pending" : "inactive" } :
    cell.portalId === "vumsi" && cell.selected && vumsiView && !(latestOperationFailed && vumsiView.pill !== "error")
      ? { label: vumsiView.label, pill: vumsiView.pill as PortalPill }
      : cell.portalId === "housera" && cell.houseraView
      ? { label: HOUSERA_VIEW_LABEL[cell.houseraView], pill: "inactive" }
      : houseraPending
      ? houseraPending
      : cell.portalId === "vrexa" && cell.vrexaInactive
      ? { label: VREXA_INACTIVE_LABEL, pill: "inactive" }
      : vrexaPending
      ? vrexaPending
      : cell.portalId === "olx_direct" && cell.state === "syncing"
      ? { label: "În moderare OLX", pill: "pending" }
      : cell.portalId === "zonata" && cell.state === "syncing"
      ? { label: "În verificare", pill: "pending" }
      : cell.portalId === "zonata" && cell.state === "needs_packet"
      ? { label: "Necesită pachet ZonaTa", pill: "pending" }
      : cell.portalId === "zonata" && cell.state === "error" && !latestOperationFailed
      ? { label: "Respins", pill: "error" }
      : cell.portalId === "imobiliare_ro" && cell.imobiliareConfirmedMode === "imoradar_only" && cell.selected && !cell.lastError && cell.state !== "error"
      ? { label: "Trimis pe imoradar24", pill: "published" }
      : PORTAL_STATE_VIEW[cell.state];
  return { cell, hideDeselectedError, unconfirmed, problem, latestOperationFailed, houseraPending, feedNotPicked, stateView };
}
