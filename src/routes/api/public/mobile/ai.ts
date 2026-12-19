import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { AiOverview } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { DEFAULT_AI_CREDIT_COSTS, type AiCreditUsage } from "@/lib/ai/credits/credits";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile/ai")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileAiOverview",
        summary: "Creditele AI ale agenției în luna curentă, costurile și funcțiile AI pornite pentru agenție.",
        output: AiOverview,
        handler: async ({ supabase, userId }) => {
          const [usage, costs, profile] = await Promise.all([
            supabase.rpc("ai_credit_usage", {}),
            supabase.from("ai_credit_costs").select("action,credits").in("action", ["listing_autofill", "text_fast"]),
            supabase.from("profiles").select("organization_id").eq("id", userId).maybeSingle(),
          ]);
          const credits = usage.error ? null : (usage.data as unknown as AiCreditUsage | null);
          const cost = (action: "listing_autofill" | "text_fast") => costs.data?.find((row) => row.action === action)?.credits ?? DEFAULT_AI_CREDIT_COSTS[action];
          const org = profile.data?.organization_id ?? null;
          const { isAiFeatureEnabled } = await import("@/lib/ai/features/features.server");
          const [descriptionEnabled, correctionEnabled] = org ? await Promise.all([isAiFeatureEnabled(org, "ai_description"), isAiFeatureEnabled(org, "ai_marketing")]) : [false, false];
          return {
            used: Number(credits?.used ?? 0) || 0,
            limit: Number(credits?.limit ?? 0) || 0,
            resetOn: typeof credits?.resetOn === "string" ? credits.resetOn : null,
            descriptionEnabled,
            descriptionCost: cost("listing_autofill"),
            correctionEnabled,
            correctionCost: cost("text_fast"),
          };
        },
      }),
      apiPost({
        name: "correctMobileListingText",
        summary: "Corectează forma unui titlu sau a unei descrieri (diacritice, punctuație), fără să schimbe faptele; întoarce doar propunerea.",
        input: z.object({ field: z.enum(["title", "description"]), text: z.string().min(1).max(20_000) }),
        output: z.object({ text: z.string(), note: z.string().nullable() }),
        handler: async ({ input, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const { correctListingTextForUser } = await import("@/lib/ai/text-correction/correction.server");
          const result = await correctListingTextForUser(supabase, userId, input.field, input.text);
          if (!result.ok) throw apiError(400, result.message);
          return { text: result.text, note: result.message ?? null };
        },
      }),
    ),
  },
});
