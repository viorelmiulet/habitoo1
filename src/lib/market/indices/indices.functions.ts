/**
 * Server functions pentru indicele de preț al locuințelor (Eurostat).
 *
 * Citirea și sincronizarea sunt rezervate superadminului. Nimic din ACP nu
 * folosește încă aceste date.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  EUROSTAT_HPI_DATASET,
  EUROSTAT_HPI_UNIT,
  MARKET_INDEX_SERIES_LIST,
  type MarketIndexSeries,
} from "./eurostat";
import type { IndexSeriesCoverage, IndexRunRecord } from "./eurostat.server";

type AuthContext = { userId: string; supabase: { rpc: (fn: string) => Promise<{ data: unknown }> } };

/** Garda de acces, exportată pentru a fi testată comportamental. */
export async function requireMarketIndexSuperadmin(context: AuthContext): Promise<void> {
  const { data } = await context.supabase.rpc("is_superadmin");
  if (data !== true) {
    throw new Error("Această operațiune este rezervată administratorilor platformei.");
  }
}

export type MarketPriceIndexOverview = {
  dataset: string;
  unit: string;
  series: IndexSeriesCoverage[];
  runs: IndexRunRecord[];
};

export const getMarketPriceIndexOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MarketPriceIndexOverview> => {
    await requireMarketIndexSuperadmin(context as unknown as AuthContext);
    const { marketIndexOverviewCore } = await import("./indices-admin.server");
    return marketIndexOverviewCore();
  });

export const syncMarketPriceIndicesNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ force: z.boolean().optional() }).parse(data ?? {}))
  .handler(async ({ context, data }) => {
    await requireMarketIndexSuperadmin(context as unknown as AuthContext);
    const { syncMarketIndicesCore } = await import("./indices-admin.server");
    return syncMarketIndicesCore((context as unknown as AuthContext).userId, data.force ?? true);
  });
