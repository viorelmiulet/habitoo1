/** Dependențele reale ale asistentului de lead-uri: model standard pentru răspuns, rapid pentru extragere, credite, funcții. */
import type { AIProvider } from "@/lib/ai/providers/types";
import type { LeadAiDeps } from "./process.server";
import { savedOrReported } from "../reliability/saved";

export async function createLeadAiDeps(): Promise<LeadAiDeps> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { resolveAiProvider } = await import("@/lib/ai/providers/registry.server");
  const { isAiFeatureEnabled } = await import("@/lib/ai/features/features.server");
  const { withAiCredits } = await import("@/lib/ai/credits/credits.server");
  const { withAiProviderFallback } = await import("@/lib/ai/providers/fallback.server");
  /** Modelul cerut, cu rezerva la un eșec temporar; `id` și `model` arată furnizorul care a răspuns ultima dată. */
  const withFallback = (primary: AIProvider | null): AIProvider | null => {
    if (!primary) return null;
    let used = primary;
    return {
      get id() { return used.id; },
      get model() { return used.model; },
      supportsTools: false,
      generate: async (req) => { const result = await withAiProviderFallback(primary, (p) => p.generate(req)); used = result.provider; return result.result; },
    };
  };
  return {
    db: supabaseAdmin,
    provider: withFallback(resolveAiProvider("standard")),
    extractProvider: withFallback(resolveAiProvider("fast")),
    isFeatureEnabled: (org) => isAiFeatureEnabled(org, "ai_lead_assist"),
    withCredits: (actor, run, isSuccess) => withAiCredits(actor, "lead_message_analysis", run, { isSuccess }),
    recordUsage: async (actor, usage) => {
      await savedOrReported("usage.lead_message_analysis", () => supabaseAdmin.from("ai_usage_events").insert({ organization_id: actor.organizationId, user_id: actor.userId,
        provider: usage.provider, model: usage.model, capability: "lead_message_analysis",
        success: usage.success, input_tokens: usage.inputTokens, output_tokens: usage.outputTokens, tokens_unknown: usage.inputTokens === null,
        latency_ms: 0, tool_calls: 0, extra_info: { stage: usage.stage } }), { organizationId: actor.organizationId, userId: actor.userId });
    },
  };
}
