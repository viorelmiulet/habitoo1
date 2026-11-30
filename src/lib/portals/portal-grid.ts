/**
 * Grila de carduri din tabul Portaluri (Setări → Portaluri și SuperAdmin):
 * starea afișată pe card, ordinea și rezumatul scurt. Pur și partajat de
 * ambele ecrane; cardul doar afișează.
 */
import type { PortalConnectionStatus } from "./registry";

export type PortalCardStatusKey = "active" | "inactive" | "requested" | "error";
export type PortalCardStatus = {
  key: PortalCardStatusKey;
  label: "Activ" | "Neactivat" | "Solicitat" | "Eroare";
  tone: "success" | "neutral" | "warning" | "danger";
};

const STATUS: Record<PortalCardStatusKey, PortalCardStatus> = {
  active: { key: "active", label: "Activ", tone: "success" },
  inactive: { key: "inactive", label: "Neactivat", tone: "neutral" },
  requested: { key: "requested", label: "Solicitat", tone: "warning" },
  error: { key: "error", label: "Eroare", tone: "danger" },
};

/**
 * Eroarea are prioritate, apoi portalul activ și conectat, apoi cererea în
 * așteptare; orice altceva este „Neactivat”.
 */
export function portalCardStatus(input: {
  activated: boolean;
  connectionStatus?: PortalConnectionStatus | undefined;
  /** Cererea de activare a agenției sau solicitarea datelor de acces e în curs. */
  requested?: boolean | undefined;
}): PortalCardStatus {
  if (input.connectionStatus === "error") return STATUS.error;
  if (input.activated && (input.connectionStatus ?? "connected") === "connected") return STATUS.active;
  if (input.requested) return STATUS.requested;
  return STATUS.inactive;
}

export const LAST_PORTAL_ID = "imobiliare_ro";

/** Păstrează ordinea primită, cu Imobiliare.ro mereu ultimul. */
export function imobiliareLast<T>(items: readonly T[], idOf: (item: T) => string): T[] {
  return [...items.filter((i) => idOf(i) !== LAST_PORTAL_ID), ...items.filter((i) => idOf(i) === LAST_PORTAL_ID)];
}

/** „Sloturi: 3 / 10”; fără total setat apare doar dacă există sloturi folosite. */
export function slotsSummaryLabel(slots: { used: number; total: number | null } | null | undefined): string | null {
  if (!slots) return null;
  if (slots.total !== null) return `Sloturi: ${slots.used} / ${slots.total}`;
  return slots.used > 0 ? `Sloturi: ${slots.used} folosite` : null;
}

export function promotionsSummaryLabel(remaining: number | null | undefined): string | null {
  return remaining === null || remaining === undefined ? null : `Promovări rămase: ${remaining}`;
}

/** Rândurile scurte de pe card; goale când portalul nu are nimic de arătat. */
export function portalCardSummary(input: {
  slots?: { used: number; total: number | null } | null | undefined;
  promotionsRemaining?: number | null | undefined;
}): string[] {
  return [slotsSummaryLabel(input.slots), promotionsSummaryLabel(input.promotionsRemaining)].filter((l): l is string => l !== null);
}
