// Cum se citește o schimbare din istoricul unei agenții (pagina „Stare agenții” de pe site și din aplicația de telefon).
import { PLAN_LABELS, normalizePlan } from "@/lib/plans";
import { subscriptionTermLabel } from "@/lib/subscription";
import type { AgencyHistoryEntry, AuditValues } from "@/lib/superadmin-agency-overview.functions";

/** Eticheta lizibilă a unei acțiuni de audit legate de agenție. */
export function agencyHistoryLabel(entry: AgencyHistoryEntry): string {
  const planOf = (v: AuditValues) =>
    typeof v?.plan === "string" ? PLAN_LABELS[normalizePlan(v.plan)] : null;
  switch (entry.action) {
    case "organization.plan_changed": {
      const from = planOf(entry.oldValues);
      const to = planOf(entry.newValues);
      return from && to ? `Plan schimbat: ${from} → ${to}` : "Plan schimbat";
    }
    case "organization.subscription_set":
      return "Abonament setat";
    case "organization.subscription_renewed":
      return "Abonament reînnoit";
    case "organization.subscription_grace_started":
      return "Intrare în cele 5 zile de după expirare (regula veche)";
    case "organization.subscription_suspended":
      return "Suspendare la expirarea abonamentului";
    case "organization.archived":
      return "Agenție arhivată";
    case "organization.unarchived":
      return "Agenție dezarhivată";
    case "organization.approved":
      return "Agenție aprobată";
    case "organization.status_changed":
      return "Status schimbat";
    case "agency.created":
      return "Agenție creată";
    default:
      return entry.action;
  }
}

/** Detalii suplimentare din valorile jurnalizate (termen, expirare etc.). */
export function agencyHistoryDetails(entry: AgencyHistoryEntry, formatDate: (value: string) => string): string | null {
  const v = entry.newValues;
  if (!v) return null;
  const parts: string[] = [];
  const term = typeof v.term === "string" ? v.term : v.subscription_term;
  if (typeof term === "string") parts.push(`termen ${subscriptionTermLabel(term)}`);
  const expires = typeof v.expires_at === "string" ? v.expires_at : v.subscription_expires_at;
  if (typeof expires === "string") parts.push(`expiră la ${formatDate(expires)}`);
  if (typeof v.reason === "string" && v.reason) parts.push(`motiv: ${v.reason}`);
  return parts.length > 0 ? parts.join(" · ") : null;
}
