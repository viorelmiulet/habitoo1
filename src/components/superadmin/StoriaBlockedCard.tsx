import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { countLabel } from "@/lib/developments/resync-view";
import { getStoriaBlockedSummary, recoverStoriaBlockedBatch } from "@/lib/portals/storia-recovery.functions";
import {
  STORIA_RECOVERY_BUSY,
  addRecoveryCounts,
  blockedPeriod,
  blockedSentence,
  emptyRecoveryCounts,
  recoveryAttempted,
  recoveryResultRows,
  type StoriaBlockedSummary,
  type StoriaRecoveryCounts,
} from "@/lib/portals/storia/recovery";

export type StoriaRecoveryRun = {
  running: boolean;
  /** Câte mesaje erau blocate la pornire. */
  total: number;
  counts: StoriaRecoveryCounts;
  error: string | null;
  finished: boolean;
  announced: number;
};

/** Cardul fără date proprii: tot ce arată vine din proprietăți (folosit și pe pagina de probă). */
export function StoriaBlockedCardView({
  summary,
  run,
  onRecover,
}: {
  summary: StoriaBlockedSummary;
  run: StoriaRecoveryRun | null;
  onRecover: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  if (summary.count === 0 && !run) return null;
  const attempted = run ? recoveryAttempted(run.counts) : 0;
  const percent = run && run.total > 0 ? Math.min(100, Math.round((attempted / run.total) * 100)) : 0;

  return (
    <section className="panel" aria-labelledby="storia-blocked-title">
      <header className="border-b border-border px-5 py-4">
        <h2 id="storia-blocked-title" className="text-sm font-semibold tracking-wide uppercase">
          Mesaje Storia blocate
        </h2>
        <p className="text-xs text-muted-foreground">
          Mesaje primite de la clienți care nu au ajuns la agenții. Recuperarea le duce la agentul apartamentului sau la
          administratorul agenției, cu data reală a mesajului. Clienții nu primesc nimic.
        </p>
      </header>

      <div className="space-y-4 p-5">
        {summary.count > 0 ? (
          <>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border p-3">
                <dt className="text-xs text-muted-foreground">Mesaje blocate</dt>
                <dd className="text-xl font-semibold tabular-nums">{summary.count}</dd>
              </div>
              <div className="rounded-lg border border-border p-3">
                <dt className="text-xs text-muted-foreground">Persoane</dt>
                <dd className="text-xl font-semibold tabular-nums">{summary.persons}</dd>
              </div>
              <div className="rounded-lg border border-border p-3">
                <dt className="text-xs text-muted-foreground">Perioada</dt>
                <dd className="text-sm font-semibold tabular-nums">{blockedPeriod(summary)}</dd>
              </div>
            </dl>
            <div>
              <h3 className="text-xs font-medium text-muted-foreground">Pe agenții</h3>
              <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
                {summary.agencies.map((a) => (
                  <li key={a.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0 [overflow-wrap:anywhere]">{a.name}</span>
                    <span className="shrink-0 font-medium tabular-nums">{countLabel(a.count, "mesaj", "mesaje")}</span>
                  </li>
                ))}
              </ul>
            </div>
          </>
        ) : null}

        {run ? (
          <div className="space-y-3 rounded-lg border border-border bg-muted/40 p-4" role="status" aria-live="polite">
            {run.running ? (
              <>
                <p className="text-sm font-medium">
                  Se recuperează: {attempted} din {run.total}
                </p>
                <Progress value={percent} aria-label="Progresul recuperării" />
              </>
            ) : run.finished ? (
              <p className="flex items-center gap-2 text-sm font-medium">
                <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
                Recuperarea s-a încheiat.{" "}
                {run.announced > 0
                  ? `Rezumatul a ajuns la ${countLabel(run.announced, "persoană", "persoane")}.`
                  : "Nu a fost nimic de anunțat."}
              </p>
            ) : (
              <p className="text-sm font-medium text-destructive">
                {run.error ?? "Recuperarea s-a întrerupt."} Apasă din nou pentru a continua de unde a rămas.
              </p>
            )}
            <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              {recoveryResultRows(run.counts).map((row) => (
                <div key={row.label} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                  <dt className="min-w-0 text-muted-foreground">{row.label}</dt>
                  <dd className="font-medium tabular-nums">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}

        {summary.count > 0 ? (
          <Button onClick={() => setConfirm(true)} disabled={run?.running === true}>
            {run?.running ? "Se recuperează…" : "Recuperează mesajele Storia"}
          </Button>
        ) : null}
      </div>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Recuperezi mesajele Storia?</AlertDialogTitle>
            <AlertDialogDescription>
              {blockedSentence(summary)} Fiecare ajunge la agentul apartamentului sau la administratorul agenției, cu data
              reală a mesajului. La final, fiecare primește un singur email și o singură notificare. Clienții nu primesc
              nimic.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Renunță</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirm(false);
                onRecover();
              }}
            >
              Recuperează
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/** Mesajele Storia rămase neprocesate, vizibile doar SuperAdminului; dispare când nu mai există. */
export function StoriaBlockedCard() {
  const qc = useQueryClient();
  const read = useServerFn(getStoriaBlockedSummary);
  const recover = useServerFn(recoverStoriaBlockedBatch);
  const summary = useQuery({ queryKey: ["storia-blocked"], queryFn: () => read() });
  const [run, setRun] = useState<StoriaRecoveryRun | null>(null);

  async function start() {
    if (run?.running || !summary.data) return;
    let state: StoriaRecoveryRun = {
      running: true, total: summary.data.count, counts: emptyRecoveryCounts(), error: null, finished: false, announced: 0,
    };
    setRun(state);
    const skip: string[] = [];
    try {
      // Grupuri mici, unul după altul; fiecare răspuns mută progresul.
      for (let guard = 0; guard < 2000; guard += 1) {
        const batch = await recover({ data: { skip } });
        if (batch.busy) {
          state = { ...state, running: false, error: STORIA_RECOVERY_BUSY };
          break;
        }
        skip.push(...batch.failedIds);
        state = { ...state, counts: addRecoveryCounts(state.counts, batch.counts), announced: batch.announced };
        if (batch.done) {
          state = { ...state, running: false, finished: true };
          break;
        }
        setRun(state);
      }
    } catch {
      state = { ...state, running: false, error: "Recuperarea s-a întrerupt." };
    }
    setRun({ ...state, running: false });
    void qc.invalidateQueries({ queryKey: ["storia-blocked"] });
    void qc.invalidateQueries({ queryKey: ["storia-unmatched"] });
  }

  if (!summary.data) return null;
  return (
    <div className="mt-6">
      <StoriaBlockedCardView summary={summary.data} run={run} onRecover={() => void start()} />
    </div>
  );
}
