/** SuperAdmin → Nomenclator localități → „Interogare live a portalurilor”: sursele și setările lor. Cine cheamă a verificat deja că utilizatorul este superadmin. */
import { MARKET_QUERY_OUTCOME_LABELS } from "./port";
import type { MarketQuerySourceView } from "./sources.functions";

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function listMarketQuerySourcesCore(): Promise<MarketQuerySourceView[]> {
    const admin = await loadAdmin();
    const { marketQueryAdapterKeys } = await import("./port");
    await import("./adapters.register");
    const adapters = new Set(marketQueryAdapterKeys());

    const { data, error } = await admin
      .from("market_query_sources")
      .select("*")
      .order("label", { ascending: true });
    if (error) throw error;

    return (data ?? []).map((row) => {
      const outcome = row.last_outcome as keyof typeof MARKET_QUERY_OUTCOME_LABELS | null;
      return {
        key: row.key,
        label: row.label,
        baseUrl: row.base_url,
        enabled: Boolean(row.enabled),
        timeoutMs: row.timeout_ms ?? 4000,
        radiusKm: Number(row.radius_km ?? 5),
        priceBandPercent: row.price_band_percent ?? 40,
        notes: row.notes ?? null,
        hasAdapter: adapters.has(row.key),
        answeredCount: row.answered_count ?? 0,
        emptyCount: row.empty_count ?? 0,
        timeoutCount: row.timeout_count ?? 0,
        errorCount: row.error_count ?? 0,
        lastOutcome: row.last_outcome ?? null,
        lastOutcomeLabel: outcome ? (MARKET_QUERY_OUTCOME_LABELS[outcome] ?? null) : null,
        lastQueryAt: row.last_query_at ?? null,
      };
    });
}

export async function setMarketQuerySourceCore(data: { key: string; enabled?: boolean | undefined; timeoutMs?: number | undefined; radiusKm?: number | undefined; priceBandPercent?: number | undefined }): Promise<{ ok: true }> {
    const admin = await loadAdmin();
    const patch: Record<string, unknown> = {};
    if (data.enabled !== undefined) patch["enabled"] = data.enabled;
    if (data.timeoutMs !== undefined) patch["timeout_ms"] = data.timeoutMs;
    if (data.radiusKm !== undefined) patch["radius_km"] = data.radiusKm;
    if (data.priceBandPercent !== undefined) patch["price_band_percent"] = data.priceBandPercent;
    if (Object.keys(patch).length === 0) return { ok: true };
    const { error } = await admin
      .from("market_query_sources")
      .update(patch as never)
      .eq("key", data.key);
    if (error) throw error;
    return { ok: true };
}
