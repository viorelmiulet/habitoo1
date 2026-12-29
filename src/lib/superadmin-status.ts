import { subscriptionState, subscriptionSummary } from "@/lib/subscription";

export type StatusTone = "success" | "warning" | "danger" | "neutral" | "primary";

export const ORG_STATUS_LABELS: Record<string, string> = {
  active: "Activă",
  trial: "În probă",
  suspended: "Suspendată",
  pending_approval: "În așteptare",
  cancelled: "Anulată",
};

/** Culorile etichetelor: Activ verde, În probă auriu, În așteptare portocaliu, Suspendat/Anulat roșu, Inactiv/arhivat gri. */
export function orgStatusBadge(org: { status: string; is_trial?: boolean | null; archived_at?: string | null }): { label: string; tone: StatusTone } {
  if (org.archived_at) return { label: "Arhivată", tone: "neutral" };
  if (org.status === "suspended" || org.status === "cancelled") return { label: ORG_STATUS_LABELS[org.status], tone: "danger" };
  if (org.status === "pending_approval") return { label: "În așteptare", tone: "warning" };
  if (org.status === "trial" || org.is_trial) return { label: "În probă", tone: "primary" };
  if (org.status === "active") return { label: "Activă", tone: "success" };
  return { label: ORG_STATUS_LABELS[org.status] ?? org.status, tone: "neutral" };
}

export function userStatusBadge(isActive: boolean): { label: string; tone: StatusTone } {
  return isActive ? { label: "Activ", tone: "success" } : { label: "Inactiv", tone: "neutral" };
}

export function initials(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  return (parts[0]?.[0] ?? "?").toUpperCase() + (parts[1]?.[0] ?? "").toUpperCase();
}

/** Doar SuperAdmin intră în zona de administrare a platformei. */
export function canAccessSuperadmin(user: { isSuperadmin?: boolean } | null | undefined): boolean {
  return user?.isSuperadmin === true;
}

/**
 * Unde ajunge un utilizator când deschide `/app`.
 * Superadminul fără agenție (și care nu impersonează pe nimeni) nu are dashboard de
 * agenție, deci intră direct în panoul platformei. Toți ceilalți rămân pe `/app`.
 */
export function dashboardHomeFor(user: {
  isSuperadmin?: boolean;
  organization?: unknown;
  impersonation?: unknown;
}): "/superadmin" | "/app" {
  if (user.isSuperadmin && !user.organization && !user.impersonation) return "/superadmin";
  return "/app";
}

/**
 * Ce afișează o pagină rezervată SuperAdmin: se încarcă, cere autentificare,
 * trimite utilizatorul înapoi sau arată conținutul.
 */
export function superadminGateDecision(
  user: { isSuperadmin?: boolean } | null | undefined,
  isLoading: boolean,
): "loading" | "signed_out" | "denied" | "granted" {
  if (isLoading) return "loading";
  if (!user) return "signed_out";
  return canAccessSuperadmin(user) ? "granted" : "denied";
}

/** Eligibilitate pentru listele administrative, fără schimbarea accesului agenției. */
export function isOperationalAgency(org: { status: string; archived_at?: string | null; subscription_expires_at?: string | null; subscription_grace_until?: string | null }, now = Date.now()): boolean {
  return !org.archived_at && (org.status === "active" || org.status === "trial") && subscriptionState(org, now).kind !== "expired";
}

type StateRow = { status: string; archivedAt: string | null; isTrial: boolean; subscriptionTerm: string | null; subscriptionExpiresAt: string | null; subscriptionGraceUntil?: string | null };

/** Cele patru cifre din capul paginii „Stare agenții”, în ordinea și cu numele de acolo. */
export function agencyStateTotals(agencies: readonly StateRow[], now: number = Date.now()): { label: string; value: number; tone: StatusTone }[] {
  const sums = agencies.map((o) => subscriptionSummary({ subscription_expires_at: o.subscriptionExpiresAt, subscription_grace_until: o.subscriptionGraceUntil ?? null, subscription_term: o.subscriptionTerm, is_trial: o.isTrial }, now));
  return [
    { label: "Active", value: agencies.filter((o) => o.status === "active" && !o.archivedAt).length, tone: "success" },
    { label: "În probă", value: agencies.filter((o) => o.isTrial).length, tone: "primary" },
    { label: "Expiră curând / în grație", value: sums.filter((s) => s.tone === "warning").length, tone: "warning" },
    { label: "Suspendate sau expirate", value: agencies.filter((o, i) => o.status === "suspended" || sums[i]?.tone === "danger").length, tone: "danger" },
  ];
}
