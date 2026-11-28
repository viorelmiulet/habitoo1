import { formatDateTime } from "@/lib/format";
import type { PortalFailureDetail } from "@/lib/portals/failure-detail";

export function PortalFailureDetails({ detail }: { detail: PortalFailureDetail }) {
  const operation = detail.operation === "withdraw" ? "Retragere" : detail.operation === "update" ? "Actualizare" : "Publicare";
  return (
    <div role="alert" className="mt-2 min-w-0 space-y-1 text-xs">
      <p className="whitespace-pre-wrap break-words text-destructive">{detail.message}</p>
      <p className="text-muted-foreground">
        {operation}{detail.occurredAt ? <> · <time dateTime={detail.occurredAt}>{formatDateTime(detail.occurredAt)}</time></> : null}
      </p>
    </div>
  );
}