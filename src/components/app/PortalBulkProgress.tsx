import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Loader2, TriangleAlert, X } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { getPortalBulkActivity } from "@/lib/portals/bulk.functions";
import { bulkPortalLine, bulkProgressLine, bulkProgressTitle, bulkReasonLine, type BulkProgressAction, type BulkProgressActivity } from "@/lib/portals/bulk-progress";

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
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** PB2: până când au fost închise rezultatele, în acest browser. */
export const BULK_CLOSED_KEY = "habitoo.portal-bulk.closed";
const readClosed = (): string | null => {
  try { return window.localStorage.getItem(BULK_CLOSED_KEY); } catch { return null; }
};

function refreshPortalLists(queryClient: Pick<QueryClient, "invalidateQueries">) {
  void Promise.all([
    queryClient.invalidateQueries({ queryKey: ["property-portals-matrix"] }),
    queryClient.invalidateQueries({ queryKey: ["portal-filter-options"] }),
    queryClient.invalidateQueries({ queryKey: ["portal-bulk-overview"] }),
  ]);
}

/** Rezultatul unei acțiuni: linia de progres, apoi portalurile, cu cele eșuate și motivul lor. */
export function PortalBulkActionCard({ action }: { action: BulkProgressAction }) {
  const [open, setOpen] = useState(false);
  const problems = action.portals.filter((portal) => portal.failed > 0 || portal.skipped > 0);
  const failed = action.portals.reduce((sum, portal) => sum + portal.failed, 0);
  const shown = action.active && !open ? problems : action.portals;
  return (
    <div className="grid gap-2" data-bulk-action={action.enabled ? "publish" : "withdraw"}>
      <div className="flex items-center gap-2">
        {action.active
          ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden />
          : failed > 0 ? <TriangleAlert className="h-4 w-4 shrink-0 text-destructive" aria-hidden /> : <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden />}
        <p className="min-w-0 flex-1 text-sm font-semibold">{bulkProgressTitle(action)}</p>
      </div>
      <p className="text-sm text-muted-foreground" data-bulk-line>{bulkProgressLine(action)}</p>
      {action.active ? (
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={action.total} aria-valuenow={action.finished} aria-label={bulkProgressTitle(action)}>
          <div className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${action.total > 0 ? Math.round((action.finished / action.total) * 100) : 0}%` }} />
        </div>
      ) : null}
      {shown.length > 0 ? (
        <ul className="grid max-h-56 gap-1.5 overflow-y-auto text-xs">
          {shown.map((portal) => (
            <li key={portal.portalId} className="min-w-0">
              <span className={portal.failed > 0 ? "font-medium text-destructive" : "text-foreground"}>{bulkPortalLine(portal, action.enabled)}</span>
              {portal.reasons.map((reason) => (
                <span key={`${reason.kind}|${reason.message}`} className="block break-words pl-3 text-muted-foreground">{bulkReasonLine(reason)}</span>
              ))}
            </li>
          ))}
        </ul>
      ) : null}
      {action.active && action.portals.length > problems.length ? (
        <button type="button" className="justify-self-start text-xs font-medium text-primary underline-offset-2 hover:underline" onClick={() => setOpen((value) => !value)}>
          {open ? "Ascunde portalurile" : "Arată toate portalurile"}
        </button>
      ) : null}
    </div>
  );
}

/** Panoul cu progresul și rezultatul; rămâne și după reîncărcarea paginii, până la „Închide”. */
export function PortalBulkPanel({ activity, onClose }: { activity: BulkProgressActivity; onClose: () => void }) {
  if (activity.actions.length === 0) return null;
  const active = activity.actions.some((action) => action.active);
  return (
    <section aria-label="Publicare și retragere în grup" aria-live="polite" data-portal-bulk-panel
      className="fixed bottom-4 left-4 z-40 grid max-h-[70vh] w-[360px] max-w-[calc(100vw-2rem)] gap-4 overflow-y-auto rounded-xl border bg-card p-4 text-card-foreground shadow-lg md:left-[284px]">
      {activity.actions.map((action) => <PortalBulkActionCard key={String(action.enabled)} action={action} />)}
      {active ? (
        <p className="text-xs text-muted-foreground">Rulează în fundal. Poți continua să lucrezi.</p>
      ) : (
        <button type="button" onClick={onClose} className="inline-flex items-center gap-1.5 justify-self-end rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted">
          <X className="h-4 w-4" aria-hidden />Închide
        </button>
      )}
    </section>
  );
}

/** Watcher global, montat o singură dată în layout-ul autentificat: citește progresul și arată panoul. */
export function PortalBulkWatcher() {
  const queryClient = useQueryClient();
  const loadActivity = useServerFn(getPortalBulkActivity);
  const jobs = useSyncExternalStore(subscribe, activePortalBulkJobs, activePortalBulkJobs);
  // Pe server și la prima randare nu se citește nimic; momentul închiderii vine din browser.
  const [closed, setClosed] = useState<string | null | undefined>(undefined);
  useEffect(() => { setClosed(readClosed()); }, []);
  const query = useQuery({
    queryKey: ["portal-bulk-activity", closed ?? null],
    queryFn: () => loadActivity({ data: closed ? { since: closed } : {} }),
    enabled: closed !== undefined,
    staleTime: 0,
    refetchInterval: (state) => (state.state.data?.actions.some((action) => action.active) || activePortalBulkJobs().length > 0 ? 2_000 : false),
  });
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
  if (!query.data) return null;
  return (
    <PortalBulkPanel
      activity={query.data}
      onClose={() => {
        const until = query.data.latest ?? new Date().toISOString();
        try { window.localStorage.setItem(BULK_CLOSED_KEY, until); } catch { /* fără stocare: se închide până la reîncărcare */ }
        setClosed(until);
      }}
    />
  );
}
