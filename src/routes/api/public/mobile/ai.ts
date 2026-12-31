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
            supabase.from("ai_credit_costs").select("action,credits").in("action", ["listing_autofill", "text_fast", "text_standard", "lead_message_analysis"]),
            supabase.from("profiles").select("organization_id").eq("id", userId).maybeSingle(),
          ]);
          const credits = usage.error ? null : (usage.data as unknown as AiCreditUsage | null);
          const cost = (action: "listing_autofill" | "text_fast" | "text_standard" | "lead_message_analysis") => costs.data?.find((row) => row.action === action)?.credits ?? DEFAULT_AI_CREDIT_COSTS[action];
          const org = profile.data?.organization_id ?? null;
          const { isAiFeatureEnabled, isOrgAiEnabled } = await import("@/lib/ai/features/features.server");
          // Fiecare comutator e cel pe care îl verifică funcția respectivă de pe site.
          const [descriptionEnabled, correctionEnabled, orgAi, leadAssistEnabled, summaryEnabled, assistantEnabled, autofillEnabled, studioEnabled, floorPlannerEnabled] = org
            ? await Promise.all([isAiFeatureEnabled(org, "ai_description"), isAiFeatureEnabled(org, "ai_marketing"), isOrgAiEnabled(org), isAiFeatureEnabled(org, "ai_lead_assist"), isAiFeatureEnabled(org, "ai_crm"), isAiFeatureEnabled(org, "ai_assistant"), isAiFeatureEnabled(org, "ai_listing_autofill"), isAiFeatureEnabled(org, "ai_media"), isAiFeatureEnabled(org, "ai_floor_planner")])
            : [false, false, false, false, false, false, false, false, false];
          return {
            used: Number(credits?.used ?? 0) || 0,
            limit: Number(credits?.limit ?? 0) || 0,
            resetOn: typeof credits?.resetOn === "string" ? credits.resetOn : null,
            descriptionEnabled,
            descriptionCost: cost("listing_autofill"),
            correctionEnabled,
            correctionCost: cost("text_fast"),
            suggestionsEnabled: orgAi && correctionEnabled,
            suggestionsCost: cost("text_standard"),
            leadAssistEnabled,
            leadAssistCost: cost("lead_message_analysis"),
            summaryEnabled,
            summaryCost: cost("text_standard"),
            assistantEnabled,
            autofillEnabled,
            autofillCost: cost("listing_autofill"),
            // Notița de apel trece prin aceeași poartă și același cost ca rezumatul clientului.
            callNoteEnabled: summaryEnabled,
            callNoteCost: cost("text_standard"),
            studioEnabled,
            floorPlannerEnabled,
          };
        },
      }),
      apiPost({
        name: "correctMobileListingText",
        summary: "Corectează forma unui titlu sau a unei descrieri (diacritice, punctuație), fără să schimbe faptele; întoarce doar propunerea.",
        input: z.object({ field: z.enum(["title", "description"]), text: z.string().min(1).max(20_000) }),
        output: z.object({ text: z.string(), note: z.string().nullable() }),
        handler: async ({ input, supabase, userId, request }) => {
          await (await import("@/lib/ai-consent.server")).assertMobileAiConsent(request, supabase, userId);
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
