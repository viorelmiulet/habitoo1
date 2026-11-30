import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { getAdsDashboard } from "@/lib/ads-dashboard.functions";
import { ADS_RANGE_DAYS, parseAdsRange, type AdsRangeDays } from "@/lib/ads-dashboard";
import { PageHeader } from "@/components/app/PageHeader";
import { SuperadminGate } from "@/components/app/SuperadminGate";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AdsDashboardView } from "@/components/superadmin/AdsDashboardView";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/superadmin/reclame")({
  validateSearch: (search: Record<string, unknown>) => ({ zile: parseAdsRange(search["zile"]) }),
  head: () => ({
    meta: [
      { title: "Habitoo CRM — Reclame" },
      { name: "description", content: "Rezultatele reclamelor Google Ads ale Habitoo, de la afișare la conversie." },
      { property: "og:title", content: "Habitoo CRM — Reclame" },
      { property: "og:description", content: "Rezultatele reclamelor Google Ads ale Habitoo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => (
    <SuperadminGate redirectTo="/app">
      <AdsPage />
    </SuperadminGate>
  ),
});

function AdsPage() {
  const { zile } = Route.useSearch();
  const navigate = Route.useNavigate();
  const load = useServerFn(getAdsDashboard);
  const query = useQuery({
    queryKey: ["superadmin", "ads-dashboard", zile],
    queryFn: () => load({ data: { days: zile } }),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
  const setRange = (days: AdsRangeDays) => navigate({ to: ".", search: { zile: days }, replace: true });
  const result = query.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reclame"
        description="Drumul unui client prin reclamele Google Ads: de la prima afișare până la înscriere."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Perioadă" className="inline-flex rounded-lg border border-border bg-card p-0.5">
              {ADS_RANGE_DAYS.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={zile === d}
                  onClick={() => setRange(d)}
                  className={cn(
                    "min-h-9 rounded-md px-3 text-sm font-medium transition-colors",
                    zile === d ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {d} zile
                </button>
              ))}
            </div>
            <Button variant="outline" size="icon" aria-label="Reîncarcă datele" title="Reîncarcă datele" disabled={query.isFetching} onClick={() => query.refetch()}>
              <RefreshCw className={cn(query.isFetching && "animate-spin")} />
            </Button>
          </div>
        }
      />

      {query.isError ? (
        <Notice tone="error">Datele reclamelor nu au putut fi încărcate. Reîncarcă pagina.</Notice>
      ) : !result ? (
        <LoadingBlocks />
      ) : !result.ok ? (
        <Notice tone={result.reason === "not_configured" ? "info" : "error"}>{result.message}</Notice>
      ) : (
        <AdsDashboardView data={result.dashboard} dimmed={query.isPlaceholderData} />
      )}
    </div>
  );
}

function Notice({ tone, children }: { tone: "error" | "info"; children: import("react").ReactNode }) {
  return (
    <p role={tone === "error" ? "alert" : "status"} className={cn("rounded-lg border p-4 text-sm", tone === "error" ? "border-danger-border bg-danger-tint text-destructive" : "border-border bg-card text-muted-foreground")}>
      {children}
    </p>
  );
}

function LoadingBlocks() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Se încarcă datele reclamelor">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-lg" />)}</div>
      <Skeleton className="h-72 rounded-lg" />
    </div>
  );
}
