import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/sonner";
import { getPortalBulkActivity, retryPortalBulkFailed } from "@/lib/portals/bulk.functions";
import { BULK_RETRY_LABEL, BULK_RETRY_NONE, bulkRetryStarted } from "@/lib/portals/deactivated-withdraw";
import { toastError } from "@/lib/errors";
import {
  bulkButtonLabel, bulkCounts, bulkDoneText, bulkDoneToReport, bulkKind, bulkPortalLine, bulkReasonLine, bulkStatusTitle, bulkSummaryLine, bulkWindowTitle,
  dismissBulkAction, visibleBulkActions,
  type BulkDismissal, type BulkKind, type BulkProgressAction, type BulkProgressActivity,
} from "@/lib/portals/bulk-progress";

/** Joburile de publicare în masă urmărite în fundal (doar în memorie). */
let activeJobs: string[] = [];
const finished = new Set<string>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const BULK_STARTED_MESSAGE = "Publicarea rulează în fundal. Poți continua să lucrezi.";

export function trackPortalBulkJob(jobId: string) {
  if (!jobId || activeJobs.includes(jobId) || finished.has(jobId)) return;
  activeJobs = [...activeJobs, jobId];
  toast.success(BULK_STARTED_MESSAGE);
  emit();
}

/** PB1: o acțiune mare pornește mai multe loturi; anunțul de pornire apare o singură dată. */
export function trackPortalBulkJobs(jobIds: string[]) {
  const fresh = [...new Set(jobIds)].filter((id) => id && !activeJobs.includes(id) && !finished.has(id));
  if (fresh.length === 0) return;
  activeJobs = [...activeJobs, ...fresh];
  toast.success(BULK_STARTED_MESSAGE);
  emit();
}

export function activePortalBulkJobs() {
  return activeJobs;
}

export function bulkFinishedMessage(done: number, failed: number) {
  return failed > 0
    ? `Publicare finalizată: ${done} reușite, ${failed} eșuate. Verifică ofertele marcate «Refuzat».`
    : `Publicare finalizată: ${done} reușite.`;
}

/** Marchează jobul terminat: un singur toast final + invalidări. */
export function finishPortalBulkJob(
  jobId: string,
  job: { done: number; failed: number },
  queryClient: Pick<QueryClient, "invalidateQueries">,
  /** Anunțurile omise din Catalog Facebook, cu motivele lor; celelalte portaluri nu adaugă nimic. */
  note: string | null = null,
) {
  if (finished.has(jobId)) return;
  finished.add(jobId);
  activeJobs = activeJobs.filter((id) => id !== jobId);
  const message = [bulkFinishedMessage(job.done, job.failed), note].filter(Boolean).join(" ");
  if (job.failed > 0) toast.error(message);
  else toast.success(message);
  void Promise.all([
    queryClient.invalidateQueries({ queryKey: ["property-portals-matrix"] }),
    queryClient.invalidateQueries({ queryKey: ["portal-filter-options"] }),
    queryClient.invalidateQueries({ queryKey: ["portal-bulk-overview"] }),
  ]);
  emit();
}

/** Doar pentru teste. */
export function resetPortalBulkJobs() {
  activeJobs = [];
  finished.clear();
  dismissal = undefined;
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** PB2: până când au fost închise rezultatele, în acest browser. */
export const BULK_CLOSED_KEY = "habitoo.portal-bulk.closed";
/** RG1: rezultatul unei direcții închis cât cealaltă încă rulează, și mesajele finale deja arătate. */
export const BULK_HIDDEN_KEY = "habitoo.portal-bulk.hidden";
export const BULK_REPORTED_KEY = "habitoo.portal-bulk.reported";

const readJson = (key: string): Partial<Record<BulkKind, string>> => {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(key) ?? "{}");
    return value && typeof value === "object" ? (value as Partial<Record<BulkKind, string>>) : {};
  } catch { return {}; }
};
const writeItem = (key: string, value: string | null) => {
  try { if (value === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, value); } catch { /* fără stocare: ține până la reîncărcare */ }
};

/** Ce a închis utilizatorul; citit din browser la prima folosire, niciodată pe server. */
let dismissal: BulkDismissal | undefined;
function currentDismissal(): BulkDismissal {
  if (!dismissal) {
    let since: string | null = null;
    try { since = window.localStorage.getItem(BULK_CLOSED_KEY); } catch { since = null; }
    dismissal = { since, hidden: readJson(BULK_HIDDEN_KEY) };
  }
  return dismissal;
}
const noDismissal = (): BulkDismissal | undefined => undefined;

function refreshPortalLists(queryClient: Pick<QueryClient, "invalidateQueries">) {
  void Promise.all([
    queryClient.invalidateQueries({ queryKey: ["property-portals-matrix"] }),
    queryClient.invalidateQueries({ queryKey: ["portal-filter-options"] }),
    queryClient.invalidateQueries({ queryKey: ["portal-bulk-overview"] }),
  ]);
}

/** Progresul acțiunilor în grup ale utilizatorului: aceeași citire pentru watcher și pentru butoane. */
function usePortalBulkActivity() {
  const loadActivity = useServerFn(getPortalBulkActivity);
  const state = useSyncExternalStore(subscribe, currentDismissal, noDismissal);
  const query = useQuery({
    queryKey: ["portal-bulk-activity", state?.since ?? null],
    queryFn: () => loadActivity({ data: state?.since ? { since: state.since } : {} }),
    enabled: state !== undefined,
    staleTime: 0,
    refetchInterval: (q) => (q.state.data?.actions.some((action) => action.active) || activePortalBulkJobs().length > 0 ? 2_000 : false),
  });
  return { state, query };
}

/** Fereastra de progres, cu aspectul celei de la republicare. „Închide” o ascunde; la final închide și rezultatul. */
export function PortalBulkDialog({ action, open, onClose, onDismiss, onRetry, retrying = false }: {
  action: BulkProgressAction; open: boolean; onClose: () => void; onDismiss: () => void;
  /** RG2: reîncearcă retragerile eșuate numai pentru că portalul era dezactivat. */
  onRetry?: () => void; retrying?: boolean;
}) {
  const reasons = (kind: "failed" | "skipped") => action.portals.flatMap((portal) =>
    portal.reasons.filter((reason) => reason.kind === kind).map((reason) => ({ key: `${portal.portalId}|${reason.message}`, text: `${portal.name} · ${bulkReasonLine(reason)}` })));
  const errors = reasons("failed");
  const skipped = reasons("skipped");
  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
      <DialogContent data-bulk-window={bulkKind(action)} className="flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-xl flex-col gap-4 overflow-hidden rounded-[18px] bg-card p-4 sm:w-full sm:p-6">
        <DialogHeader className="shrink-0 pr-6">
          <DialogTitle className="font-display">{bulkWindowTitle(action)}</DialogTitle>
          <DialogDescription>{action.enabled ? "Anunțurile alese se publică pe portalurile bifate." : "Anunțurile alese se retrag de pe portalurile bifate."}</DialogDescription>
          {action.active ? <p className="text-xs text-muted-foreground">Rulează în fundal. Poți continua să lucrezi.</p> : null}
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-1 text-sm" aria-live="polite">
          <p className="font-semibold">{bulkStatusTitle(action)}</p>
          <p data-bulk-line>{bulkSummaryLine(action)}</p>
          {errors.length ? <section><p className="font-semibold text-destructive">Erori</p><ul className="max-h-40 space-y-1 overflow-auto">{errors.map((entry) => <li key={entry.key} className="break-words">{entry.text}</li>)}</ul></section> : null}
          {skipped.length ? <section><p className="font-semibold">Sărite</p><ul className="max-h-40 space-y-1 overflow-auto text-muted-foreground">{skipped.map((entry) => <li key={entry.key} className="break-words">{entry.text}</li>)}</ul></section> : null}
          {action.portals.length ? <section><p className="font-semibold">Portaluri</p><ul className="max-h-40 space-y-1 overflow-auto text-muted-foreground">{action.portals.map((portal) => <li key={portal.portalId} className="break-words">{bulkPortalLine(portal, action.enabled)}</li>)}</ul></section> : null}
        </div>
        <DialogFooter className="shrink-0 gap-2 sm:gap-2">
          {onRetry && !action.enabled && (action.retryable ?? 0) > 0 ? (
            <Button variant="outline" className="w-full sm:w-auto" disabled={retrying} onClick={onRetry} data-bulk-retry>
              {retrying ? "Se pornește…" : BULK_RETRY_LABEL}
            </Button>
          ) : null}
          <Button variant="outline" className="w-full sm:w-auto" onClick={action.active ? onClose : onDismiss}>Închide</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Butoanele de lângă „Republică anunțurile”: câte unul pe acțiune, cât rulează sau până i se închide rezultatul. */
export function PortalBulkButtons() {
  const { state, query } = usePortalBulkActivity();
  const [open, setOpen] = useState<BulkKind | null>(null);
  const activity = query.data;
  const dismiss = useCallback((kind: BulkKind) => {
    if (!activity) return;
    const next = dismissBulkAction(currentDismissal(), activity, kind, new Date().toISOString());
    writeItem(BULK_CLOSED_KEY, next.since);
    writeItem(BULK_HIDDEN_KEY, JSON.stringify(next.hidden));
    dismissal = next;
    setOpen(null);
    emit();
  }, [activity]);
  const queryClient = useQueryClient();
  const runRetry = useServerFn(retryPortalBulkFailed);
  const retry = useMutation({
    mutationFn: () => runRetry({ data: state?.since ? { since: state.since } : {} }),
    onSuccess: async (result) => {
      toast.success(result.retried > 0 ? bulkRetryStarted(result.retried) : BULK_RETRY_NONE);
      await queryClient.invalidateQueries({ queryKey: ["portal-bulk-activity"] });
    },
    onError: (error: Error) => toastError(error),
  });
  const actions = visibleBulkActions(activity, state);
  const shown = actions.find((action) => bulkKind(action) === open);
  return (
    <>
      {actions.map((action) => (
        <Button key={bulkKind(action)} variant="outline" size="sm" data-bulk-button={bulkKind(action)} onClick={() => setOpen(bulkKind(action))}>
          <RefreshCw className={cn("size-4", action.active && "animate-spin motion-reduce:animate-none")} aria-hidden />
          {bulkButtonLabel(action)}
        </Button>
      ))}
      {shown ? <PortalBulkDialog action={shown} open onClose={() => setOpen(null)} onDismiss={() => dismiss(bulkKind(shown))} onRetry={() => retry.mutate()} retrying={retry.isPending} /> : null}
    </>
  );
}

/** Watcher global, montat o singură dată în layout: nu desenează nimic, dă mesajul final și reîmprospătează listele. */
export function PortalBulkWatcher() {
  const queryClient = useQueryClient();
  const { state, query } = usePortalBulkActivity();
  const jobs = useSyncExternalStore(subscribe, activePortalBulkJobs, activePortalBulkJobs);
  const active = query.data?.actions.some((action) => action.active) ?? false;
  const wasActive = useRef(false);
  // O acțiune nou pornită se vede imediat, fără să aștepte următoarea citire.
  useEffect(() => { if (jobs.length > 0) void queryClient.invalidateQueries({ queryKey: ["portal-bulk-activity"] }); }, [jobs, queryClient]);
  useEffect(() => {
    if (!query.data || query.isFetching) return;
    if (active) { wasActive.current = true; return; }
    if (wasActive.current || jobs.length > 0) {
      wasActive.current = false;
      if (jobs.length > 0) { jobs.forEach((id) => finished.add(id)); activeJobs = []; emit(); }
      refreshPortalLists(queryClient);
    }
  }, [active, jobs, query.data, query.isFetching, queryClient]);
  // Mesajul final: o dată pe acțiune, și după reîncărcarea paginii.
  useEffect(() => {
    if (!state || !query.data || query.isFetching) return;
    const reported = readJson(BULK_REPORTED_KEY);
    // RG2: o acțiune repornită (reîncercare) își dă din nou mesajul final când se termină.
    const running = query.data.actions.filter((action) => action.active && reported[bulkKind(action)] !== undefined);
    for (const action of running) delete reported[bulkKind(action)];
    const pending = bulkDoneToReport(query.data, state, reported);
    if (pending.length === 0) { if (running.length > 0) writeItem(BULK_REPORTED_KEY, JSON.stringify(reported)); return; }
    for (const entry of pending) {
      reported[entry.kind] = entry.mark;
      if (bulkCounts(entry.action).failed > 0) toast.error(bulkDoneText(entry.action));
      else toast.success(bulkDoneText(entry.action));
    }
    writeItem(BULK_REPORTED_KEY, JSON.stringify(reported));
  }, [state, query.data, query.isFetching]);
  return null;
}
