import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { getAgencyPortalDeactivation, setAgencyPortalActive, withdrawThenDeactivateAgencyPortalFn } from "@/lib/agency-portal-setup.functions";
import { DEACTIVATION_TEXT, deactivationLines, type PortalDeactivationPreview } from "@/lib/portals/deactivated-withdraw";

/** RG2: conținutul ferestrei, după numerele date de server. */
export function PortalDeactivateBody({ preview, loading, failed, onRetry }: { preview: PortalDeactivationPreview | undefined; loading: boolean; failed: boolean; onRetry: () => void }) {
  if (failed) return <span role="alert" className="block">{DEACTIVATION_TEXT.failed} <button type="button" className="font-semibold underline underline-offset-2" onClick={onRetry}>Reîncearcă</button></span>;
  if (loading || !preview) return <span className="block">Se numără anunțurile publicate…</span>;
  return (
    <>
      {deactivationLines(preview).map((line) => <span key={line} className="mb-2 block last:mb-0">{line}</span>)}
      {preview.pending ? <span className="block font-medium text-foreground">{DEACTIVATION_TEXT.pending}</span> : null}
    </>
  );
}

/**
 * RG2: dezactivarea unui portal de către administratorul agenției. Cu anunțuri publicate sau o retragere în curs,
 * propune „Retrage anunțurile, apoi dezactivează”; „Dezactivează acum” rămâne, cu avertizarea ei.
 */
export function PortalDeactivateDialog({ portalId, name, open, onOpenChange, onDone }: {
  portalId: string; name: string; open: boolean; onOpenChange: (open: boolean) => void; onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const loadPreview = useServerFn(getAgencyPortalDeactivation);
  const runWithdraw = useServerFn(withdrawThenDeactivateAgencyPortalFn);
  const runActive = useServerFn(setAgencyPortalActive);
  const preview = useQuery({
    queryKey: ["portal-deactivation", portalId],
    queryFn: () => loadPreview({ data: { portalId } }),
    enabled: open, staleTime: 0, gcTime: 0, retry: false,
  });
  const finish = (message: string) => {
    toast.success(message);
    void queryClient.invalidateQueries({ queryKey: ["portal-bulk-activity"] });
    void queryClient.invalidateQueries({ queryKey: ["portal-bulk-overview"] });
    onOpenChange(false);
    onDone();
  };
  const withdraw = useMutation({
    mutationFn: () => runWithdraw({ data: { portalId } }),
    onSuccess: (result) => finish(result.deactivated ? DEACTIVATION_TEXT.deactivated : DEACTIVATION_TEXT.started(name)),
    onError: (error: Error) => toastError(error),
  });
  const now = useMutation({
    mutationFn: () => runActive({ data: { portalId, activated: false } }),
    onSuccess: () => finish(DEACTIVATION_TEXT.deactivated),
    onError: (error: Error) => toastError(error),
  });
  const busy = withdraw.isPending || now.isPending;
  const hasListings = Boolean(preview.data) && ((preview.data?.published ?? 0) > 0 || (preview.data?.withdrawing ?? 0) > 0);
  return (
    <AlertDialog open={open} onOpenChange={(value) => { if (!busy) onOpenChange(value); }}>
      <AlertDialogContent data-portal-deactivate={portalId}>
        <AlertDialogHeader>
          <AlertDialogTitle>{DEACTIVATION_TEXT.title(name)}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div><PortalDeactivateBody preview={preview.data} loading={preview.isLoading} failed={preview.isError} onRetry={() => void preview.refetch()} /></div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2 sm:gap-2">
          <AlertDialogCancel disabled={busy}>{DEACTIVATION_TEXT.cancel}</AlertDialogCancel>
          {/* Fără numărul de la server nu se dezactivează nimic pe nevăzute. */}
          <Button type="button" variant={hasListings ? "outline" : "destructive"} className={hasListings ? "text-destructive" : undefined} disabled={busy || !preview.data} onClick={() => now.mutate()}>
            {now.isPending ? DEACTIVATION_TEXT.working : DEACTIVATION_TEXT.now}
          </Button>
          {hasListings ? (
            <Button type="button" disabled={busy} onClick={() => withdraw.mutate()}>
              {withdraw.isPending ? DEACTIVATION_TEXT.working : DEACTIVATION_TEXT.withdrawFirst}
            </Button>
          ) : null}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
