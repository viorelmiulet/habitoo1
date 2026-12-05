/**
 * „Publicare live” pe Acasă: apare doar cât utilizatorul are joburi de publicare în curs,
 * arată progresul pe portaluri și dispare la câteva secunde după final. Erorile sunt doar
 * marcate discret aici; notificarea lor rămâne în clopoțel.
 */
import type { CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import { Check, CircleAlert, Minus, Radio } from "lucide-react";
import { useLivePublish } from "@/hooks/use-live-publish";
import type { LivePortalState, LiveRun } from "@/lib/portals/live-publish";
import { portalDisplayName, type PortalId } from "@/lib/portals/registry";
import { cn } from "@/lib/utils";

/** Mai multe publicări simultane: se arată primele, restul se numără. */
const MAX_RUNS = 3;

const STATE_LABEL: Record<LivePortalState, string> = {
  working: "în curs",
  ok: "gata",
  error: "eroare",
  skipped: "sărit",
};

function PortalMark({ state }: { state: LivePortalState }) {
  if (state === "ok") return <Check className="check-pop size-3.5 text-success" aria-hidden />;
  if (state === "error") return <CircleAlert className="size-3.5 text-muted-foreground" aria-hidden />;
  if (state === "skipped") return <Minus className="size-3.5 text-muted-foreground" aria-hidden />;
  return <span className="pulse-dot text-ai" aria-hidden />;
}

export function LivePublishView({ runs }: { runs: LiveRun[] }) {
  if (!runs.length) return null;
  const shown = runs.slice(0, MAX_RUNS);
  return (
    <section
      aria-label="Publicare live"
      data-testid="live-publish"
      className="anim-in min-w-0 rounded-2xl border border-ai/30 bg-card p-5 shadow-sm sm:p-6"
    >
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <Radio className="size-4 text-ai" aria-hidden />
        Publicare live
      </h2>
      <ul className="mt-4 space-y-5">
        {shown.map((run) => (
          <li key={run.propertyId} data-live-run={run.propertyId} data-done={run.done}>
            <div className="flex min-w-0 items-center justify-between gap-3 text-sm">
              <Link
                to="/app/properties/$id"
                params={{ id: run.propertyId }}
                search={{ tab: "publishing" } as never}
                className="truncate font-mono font-semibold hover:text-primary"
              >
                {run.reference ?? "Proprietate"}
              </Link>
              <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground" data-live-progress>
                {run.finished} / {run.total}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={`Progresul publicării pentru ${run.reference ?? "proprietate"}`}
              aria-valuemin={0}
              aria-valuemax={run.total}
              aria-valuenow={run.finished}
              className="live-bar mt-2 h-2 rounded-full bg-muted"
            >
              <span
                className={cn("live-bar__fill rounded-full", run.done ? "bg-success" : "bg-ai")}
                style={{ "--progress": run.finished / run.total } as CSSProperties}
              />
            </div>
            <ul className="mt-3 flex flex-wrap gap-2">
              {run.portals.map((portal) => (
                <li
                  key={portal.key}
                  data-portal={portal.key}
                  data-state={portal.state}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs"
                >
                  <PortalMark state={portal.state} />
                  {portalDisplayName(portal.key as PortalId)}
                  <span className="sr-only">: {STATE_LABEL[portal.state]}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      {runs.length > shown.length ? (
        <p className="mt-4 text-xs text-muted-foreground">și încă {runs.length - shown.length} în curs</p>
      ) : null}
    </section>
  );
}

export function LivePublishCard({ userId }: { userId: string }) {
  return <LivePublishView runs={useLivePublish(userId)} />;
}
