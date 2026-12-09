/** SuperAdmin → Modele AI: ultimul refuz de cotă Gemini din ultimele 7 zile, pe model. Doar citire. */
import { parseGeminiQuotaError, type GeminiQuotaRefusal } from "./gemini-quota";

export const QUOTA_REFUSAL_WINDOW_DAYS = 7;
export type QuotaRefusalSlot = "image" | "floor_plan";

type Client = { from: (table: string) => any };

/** `models` = modelul efectiv al fiecărui slot. Sloturile fără refuz lipsesc din rezultat. */
export async function loadLastQuotaRefusals(client: Client, models: Record<QuotaRefusalSlot, string>, now: number = Date.now()): Promise<Partial<Record<QuotaRefusalSlot, GeminiQuotaRefusal>>> {
  const since = new Date(now - QUOTA_REFUSAL_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const out: Partial<Record<QuotaRefusalSlot, GeminiQuotaRefusal>> = {};
  await Promise.all((Object.keys(models) as QuotaRefusalSlot[]).map(async (slot) => {
    const { data, error } = await client.from("ai_usage_events")
      .select("created_at, extra_info")
      .eq("capability", "ai_media").eq("provider", "gemini").eq("success", false).eq("model", models[slot])
      .not("extra_info->>quota_metric", "is", null)
      .gte("created_at", since)
      .order("created_at", { ascending: false }).limit(1);
    const row = error ? null : (data?.[0] as { created_at: string; extra_info: Record<string, unknown> | null } | undefined);
    if (!row) return;
    // Valorile trec din nou prin același filtru ca la scriere: pe ecran ajung doar identificatori și numere.
    const info = row.extra_info ?? {};
    const safe = parseGeminiQuotaError({ error: { details: [{ violations: [{ quotaMetric: info["quota_metric"], quotaValue: info["quota_limit"] }] }] } });
    out[slot] = { at: row.created_at, metric: safe.quota_metric ?? null, limit: safe.quota_limit ?? null };
  }));
  return out;
}
