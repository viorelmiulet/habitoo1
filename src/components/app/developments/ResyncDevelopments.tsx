import { useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { StatusButton } from '@/components/motion';
import { resyncDevelopments } from '@/lib/developments/resync.functions';
import type { DevelopmentResyncResult } from '@/lib/developments/resync';
import { RESYNC_NOTHING_TO_START, RESYNC_STARTED, RESYNC_UP_TO_DATE, resyncCanStart, resyncLines, resyncRemovalWarning, resyncRows } from '@/lib/developments/resync-view';

/**
 * RS2: «Resincronizează toate» in the Ansambluri header. A press only checks and opens the dialog;
 * the work starts solely from «Pornește resincronizarea». Nothing runs when the page opens.
 */
export function ResyncDevelopments({ canEdit }: { canEdit: boolean }) {
  const run = useServerFn(resyncDevelopments);
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<DevelopmentResyncResult | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  // Synchronous lock: two quick presses reach the handler before React shows the button as busy.
  const lock = useRef(false);
  const mutation = useMutation({
    mutationFn: (mode: 'check' | 'start') => run({ data: { mode } }),
    onSuccess: (data) => {
      setResult(data);
      if (data.mode === 'start') void queryClient.invalidateQueries({ queryKey: ['development-summary'] });
    },
    onError: (error) => setFailure(error instanceof Error && error.message ? error.message : 'Resincronizarea ansamblurilor nu a putut fi verificată.'),
    onSettled: () => { lock.current = false; },
  });
  if (!canEdit) return null;

  const send = (mode: 'check' | 'start') => {
    if (lock.current) return;
    lock.current = true;
    setFailure(null);
    if (mode === 'check') { setResult(null); setOpen(true); }
    mutation.mutate(mode);
  };
  const pending = mutation.isPending;
  const checking = pending && mutation.variables === 'check';
  const starting = pending && mutation.variables === 'start';
  const started = result?.mode === 'start';
  const rows = result ? resyncRows(result) : [];
  const warning = result && !started ? resyncRemovalWarning(result.totals.remove) : null;
  const canStart = result != null && !started && resyncCanStart(result);

  return (
    <>
      <StatusButton type="button" variant="outline" pending={checking} failed={failure != null} pendingLabel="Se verifică…" disabled={pending} onClick={() => send('check')}>
        <RefreshCw aria-hidden />Resincronizează toate
      </StatusButton>
      <Dialog open={open} onOpenChange={(next) => { if (!pending) setOpen(next); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Resincronizează toate ansamblurile</DialogTitle>
            <DialogDescription>
              {started ? 'Progresul pe portal apare în fișa fiecărui ansamblu.' : 'Ce este de făcut pe ansamblurile pe care le poți edita.'}
            </DialogDescription>
          </DialogHeader>
          {checking ? <p role="status" className="text-sm text-muted-foreground">Se verifică ansamblurile…</p> : null}
          {failure ? <p role="alert" className="text-sm text-destructive">{failure}</p> : null}
          {started ? <p role="status" className="text-sm font-medium">{RESYNC_STARTED}</p> : null}
          {result && !started && rows.length === 0 ? <p className="text-sm">{RESYNC_UP_TO_DATE}</p> : null}
          {result && rows.length > 0 ? (
            <ul className="divide-y divide-border rounded-md border border-border" aria-label={started ? 'Ce a pornit' : 'De făcut'}>
              {rows.map(d => (
                <li key={d.id} className="space-y-1 p-3 text-sm" data-development={d.id}>
                  <p className="font-semibold break-words">{d.name || 'Ansamblu fără nume'}</p>
                  <dl className="space-y-0.5">
                    {resyncLines(d).map(line => (
                      <div key={line.label} className="flex flex-col gap-x-2 sm:flex-row">
                        <dt className="shrink-0 text-muted-foreground">{line.label}:</dt>
                        <dd className="min-w-0 break-words">{line.value}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>
          ) : null}
          {warning ? <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{warning}</p> : null}
          {result && !started && rows.length > 0 && !canStart ? <p className="text-sm text-muted-foreground">{RESYNC_NOTHING_TO_START}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>Închide</Button>
            {canStart ? (
              <StatusButton type="button" pending={starting} failed={failure != null} pendingLabel="Se pornește…" disabled={pending} onClick={() => send('start')}>
                Pornește resincronizarea
              </StatusButton>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
