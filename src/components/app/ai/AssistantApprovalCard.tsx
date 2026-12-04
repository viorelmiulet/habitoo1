/**
 * Cardul de aprobare al acțiunilor propuse de AI (mutat din pagina AI CRM).
 * O acțiune se execută doar după „Aprobă”; cardul nu decide și nu execută.
 */
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import type { CrmAgentRun } from "@/lib/ai/agents/crm/crm-client";
import type { ManagerRun } from "@/lib/ai/agents/manager/manager-client";

export type ApprovalView = {
  badge: string;
  title: string;
  entity: string | null;
  precondition: string | null;
  changes: { key: string; label: string; from: string | null; to: string }[];
  assignee: string | null;
  dueAt: string | null;
  reason: string | null;
  warnings: string[];
};

/** Propunerea agentului CRM, în forma afișată de card. */
export function crmApprovalView(run: CrmAgentRun): ApprovalView | null {
  const proposal = run.proposal;
  if (!proposal) return null;
  return {
    badge: proposal.risk === "draft" ? "Ciornă propusă" : "Propunere de acțiune",
    title: run.proposalLabel ?? "Acțiune propusă",
    entity: proposal.entity.label,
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
  };
}

/** Acțiunea în așteptare dintr-un plan al managerului. */
export function managerApprovalView(run: ManagerRun): ApprovalView | null {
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

export function AssistantApprovalCard({
  view,
  onDecision,
  busy,
}: {
  view: ApprovalView;
  onDecision: (approved: boolean) => void;
  busy: boolean;
}) {
  return (
    <Card data-testid="assistant-approval" className="border-primary/40">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{view.badge}</Badge>
          <Badge variant="outline">Așteaptă aprobarea ta</Badge>
        </div>
        <CardTitle className="text-base">{view.title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {view.entity ? (
          <p>
            <span className="text-muted-foreground">Entitate: </span>
            {view.entity}
          </p>
        ) : null}
        {view.precondition ? (
          <p className="text-xs text-muted-foreground">{view.precondition}</p>
        ) : null}
        <div className="space-y-1">
          {view.changes.map((change) => (
            <p key={change.key}>
              <span className="text-muted-foreground">{change.label}: </span>
              {change.from ? (
                <>
                  <span className="line-through opacity-70">{change.from}</span>
                  {" → "}
                </>
              ) : null}
              <span className="font-medium">{change.to}</span>
            </p>
          ))}
        </div>
        {view.assignee ? (
          <p>
            <span className="text-muted-foreground">Responsabil: </span>
            {view.assignee}
          </p>
        ) : null}
        {view.dueAt ? (
          <p>
            <span className="text-muted-foreground">Termen: </span>
            {new Date(view.dueAt).toLocaleString("ro-RO")}
          </p>
        ) : null}
        {view.reason ? <p className="text-muted-foreground">{view.reason}</p> : null}
        {view.warnings.map((warning) => (
          <p key={warning} className="text-xs text-muted-foreground">
            {warning}
          </p>
        ))}
        <Separator />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={busy} onClick={() => onDecision(false)}>
            Respinge
          </Button>
          <Button size="sm" disabled={busy} onClick={() => onDecision(true)}>
            {busy ? "Se procesează…" : "Aprobă"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
