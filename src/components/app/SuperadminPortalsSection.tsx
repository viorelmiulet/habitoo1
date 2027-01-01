import { Link } from "@tanstack/react-router";
import { PortalLogo } from "@/components/app/PortalLogo";
import { PortalSearchEmpty, PortalSearchField, usePortalSearch } from "@/components/app/PortalSearch";
import { Skeleton } from "@/components/ui/skeleton";
import { getPortalDefinition } from "@/lib/portals/registry";
import { agenciesLabel, publishedLabel, withPublishedCounts, type PortalCard, type PortalPublishedFigure } from "@/lib/superadmin-portals";
import { connectionsLabel, portalHealthLabel, type PortalHealthState } from "@/lib/portal-connection-health";
import type { SuperadminTodo } from "@/lib/superadmin-todo";
import { cn } from "@/lib/utils";

const stateCls: Record<PortalHealthState, string> = {
  ok: "bg-success/15 text-success",
  agencies: "bg-gold-tint text-gold-dark",
  integration: "bg-danger-tint text-destructive",
};

export function PortalsSection({ portals: base, counts, todo, loading }: { portals: PortalCard[] | undefined; counts: Record<string, PortalPublishedFigure> | undefined; todo: SuperadminTodo | undefined; loading: boolean }) {
  // Până sosește numărătoarea, sau dacă ea eșuează, cardurile arată „–” în locul numărului.
  const portals = base && counts ? withPublishedCounts(base, counts) : base;
  const search = usePortalSearch(portals, (p) => ({ id: p.portal, name: getPortalDefinition(p.portal)?.display_name ?? p.portal }));
  return (
    <section className="min-w-0 rounded-[14px] border border-border bg-surface" data-testid="superadmin-portals">
      <header className="space-y-1 border-b border-border px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold">Portaluri</h2>
          <Link to="/superadmin/portals" className="text-sm font-semibold text-gold-dark hover:underline">
            Configurări
          </Link>
        </div>
        {todo && portals ? (
          <p className="text-[13px] text-muted-foreground">{connectionsLabel(todo.counts.failingConnections)}</p>
        ) : null}
      </header>
      {loading ? null : <PortalSearchField {...search.field} className="mx-5 mt-5" />}
      {search.empty ? <PortalSearchEmpty onReset={search.clear} className="px-5 pt-5 pb-0" /> : null}
      <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-4">
        {loading || !portals ? (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)
        ) : portals.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nicio conexiune de portal activată.</p>
        ) : (
          search.visible.map((p) => {
            const name = getPortalDefinition(p.portal)?.display_name ?? p.portal;
            return (
              <div key={p.portal} className="flex min-w-0 items-center gap-3 rounded-xl border border-border p-3">
                <PortalLogo portalId={p.portal} name={name} className="size-9 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {agenciesLabel(p.agencies)} · {publishedLabel(p)}
                  </p>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap",
                    stateCls[p.state],
                  )}
                >
                  {portalHealthLabel(p.state, p.failingAgencies)}
                </span>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
