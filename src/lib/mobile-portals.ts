import { publicPortalLogoSrc } from "@/components/app/PortalLogo";
import type { PropertyPortalCell } from "@/lib/portals.functions";
import { portalCardState, portalNoSlotsMessage, portalSlotLine, type PortalSlotFigures, type PortalTickLock, portalTickLock } from "@/lib/portals/portal-tick";
import { canSchedulePortal, resendLabel, SCHEDULE_TEXT, scheduleView } from "@/lib/mobile-portal-hub";
import { portalCanPublish, portalLogoIds } from "@/lib/portals/registry";
import { sortPromotionPortals } from "@/lib/promotion-portal-order";

/** Adresele absolute ale logo-urilor unui portal, din aceeași sursă ca pe site; perechile (Storia + OLX) le trimit pe toate. */
export function mobilePortalLogos(portalId: string, origin: string): string[] {
  const base = origin.replace(/\/+$/, "");
  return portalLogoIds(portalId as Parameters<typeof portalLogoIds>[0]).flatMap((id) => {
    const src = publicPortalLogoSrc(id);
    if (!src) return [];
    if (/^(https?:|data:)/i.test(src)) return [src];
    return [`${base}${src.startsWith("/") ? "" : "/"}${src}`];
  });
}

/** Ordinea cardurilor din fila Publicare de pe site: VDI ia locul Imobiliare.ro, care rămâne ultimul. */
export function sortPublishingPortals<T>(items: readonly T[], portalIdOf: (item: T) => string): T[] {
  const ordered = [...items];
  const imobiliare = ordered.findIndex((item) => portalIdOf(item) === "imobiliare_ro");
  const vdi = ordered.findIndex((item) => portalIdOf(item) === "vdi");
  if (imobiliare >= 0 && vdi >= 0) [ordered[imobiliare], ordered[vdi]] = [ordered[vdi] as T, ordered[imobiliare] as T];
  return sortPromotionPortals(ordered, portalIdOf);
}

export type MobilePortalRules = {
  scheduled: ReadonlySet<string>;
  /** MB3: momentul fiecărei programări; fără el cardul spune doar că publicarea este programată. */
  scheduledAt: ReadonlyMap<string, string>;
  busy: ReadonlySet<string>;
  latestFailed: ReadonlySet<string>;
  slots: ReadonlyMap<string, PortalSlotFigures>;
  /** Motivul pentru care anunțul nu poate pleca deloc (contactul agentului). */
  contactBlock: string | null;
  canManage: boolean;
};

/** Fără date în plus: doar programările, ca înainte de PT2. */
export function mobilePortalRules(over: Partial<MobilePortalRules> = {}): MobilePortalRules {
  return { scheduled: new Set(), scheduledAt: new Map(), busy: new Set(), latestFailed: new Set(), slots: new Map(), contactBlock: null, canManage: true, ...over };
}

/** Bifa unui portal, cu regulile din fila Publicare de pe site (`portalTickLock`); `value` este bifa de pe ecran. */
export function mobilePortalLock(cell: PropertyPortalCell, rules: MobilePortalRules, value = cell.selected): PortalTickLock | null {
  return portalTickLock({
    portalId: cell.portalId,
    availability: cell.availability,
    configured: cell.configured,
    selected: cell.selected,
    value,
    editing: true,
    canManage: rules.canManage,
    slot: rules.slots.get(cell.portalId),
    busy: rules.busy.has(cell.portalId),
    missing: cell.missingRequirements.length,
    scheduled: rules.scheduled.has(cell.portalId),
    contactBlocked: Boolean(rules.contactBlock),
  });
}

/** Motivul, în cuvinte, pentru care bifa nu poate fi schimbată de pe telefon. */
export function mobilePortalLockReason(lock: PortalTickLock, cell: PropertyPortalCell, rules: MobilePortalRules): string {
  switch (lock) {
    case "soon":
    case "unavailable":
      return "Publicarea pe acest portal nu este încă disponibilă.";
    case "read_only":
    case "no_right":
      return "Nu poți schimba portalurile acestui anunț.";
    case "not_configured":
      return "Portalul nu este conectat. Conectează-l din Setări, pe site.";
    case "scheduled":
      return SCHEDULE_TEXT.lock(rules.scheduledAt.get(cell.portalId));
    case "busy":
      return "Portalul are o operațiune în curs. Încearcă din nou după ce se termină.";
    case "no_slots":
      return portalNoSlotsMessage(rules.slots.get(cell.portalId));
    case "missing":
      return `Lipsesc: ${cell.missingRequirements.join(", ")}.`;
    case "contact":
      return rules.contactBlock ?? "Lipsesc datele de contact ale agentului.";
  }
}

/** Portalurile activate ale agenției, în ordinea de pe site, cu logo, stare și bifa blocată sau nu, ca pe site. */
export function mobilePortalRows(cells: readonly PropertyPortalCell[], rules: MobilePortalRules, origin: string) {
  return sortPublishingPortals(
    cells.filter((cell) => cell.availability === "available"),
    (cell) => cell.portalId,
  ).map((raw) => {
    const busy = rules.busy.has(raw.portalId);
    const { cell, stateView } = portalCardState({ cell: raw, value: raw.selected, busy, latestFailed: rules.latestFailed.has(raw.portalId) });
    const lock = mobilePortalLock(raw, rules);
    return {
      id: cell.portalId,
      name: cell.portalName,
      logos: mobilePortalLogos(cell.portalId, origin),
      selected: cell.selected,
      state: cell.state,
      stateLabel: stateView.label,
      stateTone: stateView.pill,
      configured: cell.configured,
      error: cell.lastError,
      warning: cell.mediaWarning,
      publicUrl: cell.publicUrl,
      missing: cell.missingRequirements,
      scheduled: rules.scheduled.has(cell.portalId),
      lock: lock ? mobilePortalLockReason(lock, raw, rules) : null,
      slots: portalSlotLine(rules.slots.get(cell.portalId)),
      // MB3: programarea, butonul ei și retrimiterea, cu condițiile cardului de pe site.
      schedule: rules.scheduledAt.has(cell.portalId) ? scheduleView(rules.scheduledAt.get(cell.portalId) as string) : null,
      canSchedule: canSchedulePortal({ canManage: rules.canManage, canPublish: portalCanPublish(raw.portalId), configured: raw.configured, selected: raw.selected, scheduled: rules.scheduled.has(raw.portalId), lock: rules.contactBlock ? "contact" : lock }),
      canManageSchedule: rules.canManage && rules.scheduled.has(raw.portalId),
      resend: resendLabel({ portalId: raw.portalId, canManage: rules.canManage, configured: raw.configured, available: raw.availability === "available", busy, error: raw.state === "error" || Boolean(raw.lastError), unconfirmed: raw.unconfirmedUpdate === true, lastSyncAt: raw.lastSyncAt }),
    };
  });
}

/**
 * Verificarea de dinaintea trimiterii: prima bifă schimbată pe care regulile de pe site nu o permit, cu motivul;
 * null când toate schimbările sunt permise. Bifele neschimbate nu se judecă.
 */
export function mobilePortalRefusal(cells: readonly PropertyPortalCell[], wanted: readonly { portalId: string; enabled: boolean }[], rules: MobilePortalRules): string | null {
  const byId = new Map(cells.map((cell) => [cell.portalId, cell]));
  for (const item of wanted) {
    const cell = byId.get(item.portalId);
    // Un portal necunoscut sau neactivat nu ajunge oricum în coadă (`portalSelections`).
    if (!cell || item.enabled === cell.selected) continue;
    const lock = mobilePortalLock(cell, rules);
    if (lock) return `${cell.portalName}: ${mobilePortalLockReason(lock, cell, rules)}`;
  }
  return null;
}
