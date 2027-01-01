/**
 * Cardul de aprobare al acțiunilor propuse de AI (mutat din pagina AI CRM).
 * O acțiune se execută doar după „Aprobă”; cardul nu decide și nu execută.
 */
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { crmApprovalView, managerApprovalView, type ApprovalView } from "@/lib/ai/assistant/approval";

export { crmApprovalView, managerApprovalView, type ApprovalView };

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
            <span className="text-muted-foreground">{view.entityLabel ?? "Entitate"}: </span>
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
        {(view.details ?? []).map((detail) => (
          <details key={detail.label} data-testid="assistant-approval-details" className="rounded-md border border-border px-3 py-2 text-xs">
            <summary className="cursor-pointer text-foreground">{detail.label}</summary>
            <p className="mt-2 max-h-40 overflow-y-auto break-words text-muted-foreground">{detail.items.join(", ")}</p>
          </details>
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
