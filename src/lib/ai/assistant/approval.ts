/**
 * Acțiunea propusă de Habi, în forma afișată de cardul de aprobare.
 * Modul pur: același rezultat pe site și în aplicația de telefon.
 */
import type { CrmRunView } from "@/lib/ai/agents/crm/runtime.server";
import type { ManagerRunView } from "@/lib/ai/agents/manager/runtime.server";
import { isPortalActionTool } from "@/lib/ai/agents/portal/actions";

export type ApprovalView = {
  badge: string;
  title: string;
  entity: string | null;
  /** Cum se numește pe card elementul acțiunii; lipsă = „Entitate”. */
  entityLabel?: string;
  precondition: string | null;
  changes: { key: string; label: string; from: string | null; to: string }[];
  assignee: string | null;
  dueAt: string | null;
  reason: string | null;
  warnings: string[];
  /** HP4: liste care se deschid pe card (referințele unui lot). */
  details?: { label: string; items: string[] }[];
};

/** Propunerea agentului CRM, în forma afișată de card. */
export function crmApprovalView(run: CrmRunView): ApprovalView | null {
  const proposal = run.proposal;
  if (!proposal) return null;
  return {
    badge: proposal.risk === "draft" ? "Ciornă propusă" : "Propunere de acțiune",
    title: run.proposalLabel ?? "Acțiune propusă",
    entity: proposal.entity.label,
    ...(isPortalActionTool(proposal.tool) ? { entityLabel: /^\d+ (de )?anunțuri$/.test(proposal.entity.label) ? "Anunțuri" : "Anunț" } : {}),
    precondition: proposal.precondition
      ? `${proposal.precondition.label}: ${proposal.precondition.value ?? "—"}`
      : null,
    changes: proposal.changes.map((change) => ({
      key: change.field,
      label: change.label,
      from: change.from,
      to: change.to,
    })),
    assignee: proposal.assigneeLabel,
    dueAt: proposal.dueAt,
    reason: proposal.reason,
    warnings: proposal.warnings ?? [],
    ...(proposal.details && proposal.details.length > 0 ? { details: proposal.details } : {}),
  };
}

/** Acțiunea în așteptare dintr-un plan al managerului. */
export function managerApprovalView(run: ManagerRunView): ApprovalView | null {
  const approval = run.status === "suspended" ? run.approval : null;
  if (!approval) return null;
  return {
    badge: "Propunere de acțiune",
    title: approval.label,
    entity: null,
    precondition: null,
    changes: approval.changes.map((change) => ({
      key: change.label,
      label: change.label,
      from: change.from,
      to: change.to,
    })),
    assignee: null,
    dueAt: null,
    reason: null,
    warnings: approval.warnings,
  };
}
