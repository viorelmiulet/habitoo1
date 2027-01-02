/** SuperAdmin → Nomenclator localități → indicele Eurostat: starea și sincronizarea la cerere. Cine cheamă a verificat deja că utilizatorul este superadmin. */
import { EUROSTAT_HPI_DATASET, EUROSTAT_HPI_UNIT, MARKET_INDEX_SERIES_LIST, type MarketIndexSeries } from "./eurostat";
import type { MarketPriceIndexOverview } from "./indices.functions";

async function loadRepository() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { createIndicesRepository } = await import("./eurostat.server");
  return createIndicesRepository(supabaseAdmin as never);
}

export async function marketIndexOverviewCore(): Promise<MarketPriceIndexOverview> {
  const repository = await loadRepository();
  const [series, runs] = await Promise.all([repository.coverage(), repository.lastRuns(5)]);
  return { dataset: EUROSTAT_HPI_DATASET, unit: EUROSTAT_HPI_UNIT, series, runs };
}

export async function syncMarketIndicesCore(actorId: string, force: boolean) {
  const repository = await loadRepository();
  const { syncMarketPriceIndices } = await import("./eurostat.server");
  const outcome = await syncMarketPriceIndices(repository, { actorId, force });
  return {
    status: outcome.status,
    counts: outcome.counts,
    errors: outcome.errors,
    series: outcome.series.map((entry) => ({ series: entry.series as MarketIndexSeries, counts: entry.counts, newest: entry.newest })),
    seriesList: MARKET_INDEX_SERIES_LIST,
  };
}
