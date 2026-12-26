import { StatusButton } from "@/components/motion";
import { useEffect, useMemo, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  getDevelopmentPortalSelections,
  getDevelopmentPortalStates,
  resumeDevelopmentPortalUnits,
  setDevelopmentPortalSelections,
} from '@/lib/developments/portal-selections.functions';
import { UNIT_OPERATION_STARTED, type UnitOperationResult } from '@/lib/developments/unit-operations';
import { toast } from '@/components/ui/sonner';
import { errorMessage } from '@/lib/developments/error-message';

type PendingChange = { portalKey: string; enabled: boolean };

export function DevelopmentPortalSelections({ id, editable, storiaConnected, missingPageContent = false }: { id: string; editable: boolean; storiaConnected: boolean; missingPageContent?: boolean }) {
  const load = useServerFn(getDevelopmentPortalSelections);
  const loadStates = useServerFn(getDevelopmentPortalStates);
  const save = useServerFn(setDevelopmentPortalSelections);
  const resume = useServerFn(resumeDevelopmentPortalUnits);
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Record<string, boolean>>({});
  const q = useQuery({
    queryKey: ['development-portal-selections', id],
    queryFn: () => load({ data: { id } }),
    refetchInterval: 3000,
  });
  const states = useQuery({
    queryKey: ['development-portal-states', id],
    queryFn: () => loadStates({ data: { id } }),
  });

  const saved = useMemo(
    () => new Map((q.data?.selections ?? []).map(selection => [selection.portal_key, selection.enabled])),
    [q.data?.selections],
  );
  // Operations lock per portal: only the portals of an open operation are held; the rest stay editable.
  const activeJobs = useMemo(() => q.data?.activeJobs ?? [], [q.data?.activeJobs]);
  const busy = useMemo(() => {
    const map = new Map<string, { enabled: boolean; processed: number; total: number }>();
    for (const job of activeJobs) for (const change of job.changes) {
      if (!map.has(change.portal_key)) map.set(change.portal_key, { enabled: change.enabled, processed: job.processed, total: job.total });
    }
    return map;
  }, [activeJobs]);
  const pending = useMemo<PendingChange[]>(
    () => (q.data?.portals ?? []).flatMap(portal => {
      const previous = saved.get(portal.id) ?? false;
      const enabled = draft[portal.id] ?? previous;
      return enabled === previous ? [] : [{ portalKey: portal.id, enabled }];
    }),
    [draft, q.data?.portals, saved],
  );
  // A change on a portal that got busy meanwhile stays in the draft and is sent only after its operation ends.
  const changes = useMemo(() => pending.filter(change => !busy.has(change.portalKey)), [pending, busy]);
  const held = pending.length - changes.length;

  const mutation = useMutation({
    mutationFn: (sent: PendingChange[]) => save({ data: { id, changes: sent } }),
    onSuccess: (result, sent) => {
      setDraft(current => {
        const next = { ...current };
        for (const change of sent) delete next[change.portalKey];
        return next;
      });
      if (result.jobId) toast.success(UNIT_OPERATION_STARTED);
      void q.refetch();
      void qc.invalidateQueries({ queryKey: ['development-publishing', id] });
    },
    onError: error => {
      toast.error(errorMessage(error, 'Selecțiile nu au putut fi salvate.'));
      void q.refetch();
    },
  });

  // Units left unticked by an interrupted operation: started only by this button, for one free ticked portal.
  const refetchSelections = q.refetch;
  const resumeMutation = useMutation({
    mutationFn: (portalKey: string) => resume({ data: { id, portalKey } }),
    onSuccess: started => {
      if (started.jobId) toast.success(UNIT_OPERATION_STARTED);
      else if (started.message) toast.info(started.message);
      void refetchSelections();
      void states.refetch();
    },
    onError: error => {
      toast.error(errorMessage(error, 'Reluarea nu a putut fi pornită.'));
      void refetchSelections();
    },
  });

  // The states are read again whenever an operation ends, including one that ended before any poll saw it running.
  const activeIds = activeJobs.map(job => job.id).join(',');
  const finishedJobId = q.data?.job?.id ?? null;
  const seenActiveIds = useRef<string[]>([]);
  const lastFinishedJobId = useRef<string | null | undefined>(undefined);
  const refetchStates = states.refetch;
  useEffect(() => {
    if (!q.data) return;
    const current = activeIds ? activeIds.split(',') : [];
    const ended = seenActiveIds.current.some(jobId => !current.includes(jobId));
    const newlyFinished = lastFinishedJobId.current !== undefined && finishedJobId !== null && lastFinishedJobId.current !== finishedJobId;
    if (ended || newlyFinished) void refetchStates();
    seenActiveIds.current = current;
    lastFinishedJobId.current = finishedJobId;
  }, [q.data, activeIds, finishedJobId, refetchStates]);
  const result = q.data?.job?.result as unknown as UnitOperationResult | undefined;
  const portalName = (portalKey: string) => q.data?.portals.find(portal => portal.id === portalKey)?.name ?? portalKey;
  const isParentOnly = (portalKey: string) => q.data?.portals.find(portal => portal.id === portalKey)?.parentOnly === true;
  const operationChanges = q.data?.job?.changes ?? [];
  const operationNames = operationChanges.map(change => portalName(change.portal_key)).join(', ');
  const parentOnlyOperation = operationChanges.length > 0 && operationChanges.every(change => isParentOnly(change.portal_key));

  const setChecked = (portalKey: string, enabled: boolean) => {
    setDraft(current => {
      const next = { ...current };
      if (enabled === (saved.get(portalKey) ?? false)) delete next[portalKey];
      else next[portalKey] = enabled;
      return next;
    });
  };

  const applyChanges = () => {
    if (!changes.length) return;
    const parentOnly = isParentOnly;
    const off = changes.filter(change => !change.enabled);
    const withdrawals = off.filter(change => !parentOnly(change.portalKey)).map(change => portalName(change.portalKey));
    const parents = off.filter(change => parentOnly(change.portalKey)).map(change => portalName(change.portalKey));
    const question = [
      withdrawals.length ? `Retragi unitățile ansamblului de pe: ${withdrawals.join(', ')}?` : null,
      parents.length ? `Retragi ansamblul de pe: ${parents.join(', ')}? Unitățile publicate rămân neschimbate.` : null,
    ].filter(Boolean).join('\n');
    if (question && !window.confirm(question)) return;
    mutation.mutate(changes);
  };

  return <section className="space-y-3 border-b pb-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">Portaluri ansamblu</h2>
      <Button type="button" variant="outline" size="sm" disabled={states.isFetching} onClick={() => void states.refetch()}>
        Actualizează starea
      </Button>
    </div>
    {missingPageContent ? <p className="text-sm text-muted-foreground">Fără descriere și fotografie, unele portaluri nu afișează pagina ansamblului.</p> : null}
    {q.isError ? <p role="alert" className="text-sm text-destructive">Portalurile ansamblului nu au putut fi citite.</p> : null}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{q.data?.portals.map(portal => {
      const enabled = draft[portal.id] ?? saved.get(portal.id) ?? false;
      const status = states.data?.portals.find(item => item.portalId === portal.id);
      const showStatus = saved.get(portal.id) === true && status && !status.parentOnly;
      const parent = status?.parentOnly && (saved.get(portal.id) === true || status.development?.status !== 'draft') ? status.development : undefined;
      const notAllowed = Boolean(q.data?.allowedPortals) && !q.data?.allowedPortals?.includes(portal.id) && !enabled;
      const working = busy.get(portal.id);
      const mayEnable = !q.data?.allowedPortals || q.data.allowedPortals.includes(portal.id);
      const remaining = editable && mayEnable && !working && !portal.parentOnly && saved.get(portal.id) === true ? status?.remaining ?? 0 : 0;
      const developmentLabel = status?.developmentState === 'published' ? 'Publicat' : status?.developmentState === 'error' ? 'Cu erori' : 'Nepublicat';
      return <label key={portal.id} className="flex min-h-11 items-start gap-2">
        <Checkbox
          className="mt-0.5"
          aria-label={portal.id === 'storia' ? 'Storia — Cont dezvoltator' : portal.name}
          checked={enabled}
          disabled={!editable || mutation.isPending || Boolean(working) || (portal.id === 'storia' && !storiaConnected && !enabled) || notAllowed}
          onCheckedChange={value => setChecked(portal.id, value === true)}
        />
        <span>
          <span>{portal.id === 'storia' ? 'Storia — Cont dezvoltator' : portal.name}</span>
          {working ? <span className="block text-xs text-muted-foreground" aria-live="polite">
            {portal.parentOnly ? 'Ansamblul se trimite către portal.' : `${working.enabled ? 'Se publică' : 'Se retrage'}: ${working.processed} din ${working.total} unități`}
          </span> : null}
          {notAllowed ? <span className="block text-xs text-muted-foreground">Nepermis de administrator</span> : null}
          {showStatus ? <span className="block text-xs text-muted-foreground">
            {status.covered
              ? `${status.published} din ${status.total} unități publicate${status.errors ? ` · ${status.errors} cu erori` : ''}`
              : `${status.selected} din ${status.total} unități bifate`}
          </span> : null}
          {showStatus && status.developmentState ? <span className="block text-xs text-muted-foreground">Ansamblul: {developmentLabel}</span> : null}
          {portal.parentOnly ? <span className="block text-xs text-muted-foreground">Se publică doar ansamblul; unitățile nu sunt bifate automat.</span> : null}
          {parent ? <span className="block text-xs text-muted-foreground">Ansamblul: {parent.label}{parent.url ? <> · <a href={parent.url} target="_blank" rel="noopener noreferrer" className="underline" onClick={event => event.stopPropagation()}>Vezi pe {portal.name}</a></> : null}</span> : null}
          {parent?.note ? <span className="block text-xs text-muted-foreground">{parent.note}</span> : null}
          {parent?.error ? <span role="alert" className="block whitespace-pre-line text-xs text-destructive">{parent.error}</span> : null}
          {remaining > 0 ? <span className="mt-1 block">
            <Button type="button" variant="outline" size="sm" disabled={resumeMutation.isPending || mutation.isPending} onClick={event => { event.preventDefault(); event.stopPropagation(); resumeMutation.mutate(portal.id); }}>
              Reia unitățile rămase ({remaining})
            </Button>
          </span> : null}
        </span>
      </label>;
    })}</div>
    {changes.length ? <p className="text-sm text-muted-foreground" aria-live="polite">
      {changes.length === 1 ? '1 modificare de aplicat' : `${changes.length} modificări de aplicat`}
    </p> : null}
    {held ? <p className="text-sm text-muted-foreground" aria-live="polite">
      {held === 1 ? '1 modificare așteaptă terminarea operației de pe portalul ei.' : `${held} modificări așteaptă terminarea operațiilor de pe portalurile lor.`}
    </p> : null}
    <div className="flex flex-wrap items-center gap-2">
      <StatusButton type="button" disabled={!editable || !changes.length || mutation.isPending} onClick={applyChanges} pending={mutation.isPending} failed={mutation.isError}>
        Salvează și publică
      </StatusButton>
      {pending.length ? <Button type="button" variant="link" disabled={mutation.isPending} onClick={() => setDraft({})}>
        Renunță la modificări
      </Button> : null}
    </div>
    {activeJobs.length ? <div className="space-y-1 text-sm">
      <h3 className="font-medium">Operații în curs</h3>
      {activeJobs.map(job => {
        const on = job.changes.filter(change => change.enabled).map(change => portalName(change.portal_key));
        const off = job.changes.filter(change => !change.enabled).map(change => portalName(change.portal_key));
        const what = [on.length ? `Publicare: ${on.join(', ')}` : null, off.length ? `Retragere: ${off.join(', ')}` : null].filter(Boolean).join(' · ');
        const parentJob = job.changes.length > 0 && job.changes.every(change => isParentOnly(change.portal_key));
        return <p key={job.id} aria-live="polite">{what} — {parentJob ? 'ansamblul se trimite către portal.' : `${job.processed} din ${job.total} unități`}</p>;
      })}
    </div> : null}
    {q.data?.job ? <div className="space-y-2 text-sm">
      <h3 className="font-medium">Ultima operație — {operationNames}</h3>
      {parentOnlyOperation ? <p>Operația privește doar ansamblul; unitățile nu au fost modificate. Starea apare pe cardul portalului.</p> : <p>
        {result?.succeeded?.filter(item => !('skip' in item && item.skip)).length ?? 0} unități procesate, {result?.succeeded?.filter(item => 'skip' in item && item.skip).length ?? 0} sărite, {(result?.failed?.length ?? 0) + (q.data.job.status === 'error' ? q.data.job.total - q.data.job.processed : 0)} eșuate.
      </p>}
      {q.data.job.last_error ? <p className="text-destructive">{q.data.job.last_error}</p> : null}
      {result?.failed?.map((item, index) => <p key={`${item.propertyId}-${index}`} className="text-destructive">{item.reference ?? item.propertyId}: {item.reason}</p>)}
    </div> : null}
  </section>;
}
