import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { LeadAi } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { loadMobileLeadAi } from "@/lib/mobile-ai.server";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile/leads/$id/ai")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileLeadAi",
        summary: "Ultima analiză AI a unui lead: scor, intenție, răspuns propus și cererea extrasă din conversație.",
        input: z.object({ id: z.uuid() }),
        output: LeadAi,
        handler: async ({ input, supabase }) => loadMobileLeadAi(supabase, input.id),
      }),
      apiPost({
        name: "analyzeMobileLead",
        summary: "Analizează ultimul mesaj al lead-ului sau nota lui, cu același motor ca pe site; nu trimite nimic clientului și nu schimbă lead-ul.",
        input: z.object({ id: z.uuid(), source: z.enum(["lead", "note"]) }),
        output: LeadAi,
        handler: async ({ input, supabase, userId, request }) => {
          await (await import("@/lib/ai-consent.server")).assertMobileAiConsent(request, supabase, userId);
          await assertMobileOrgActive(userId);
          const { analyzeLeadForUser } = await import("@/lib/ai/lead-assist/manual.server");
          const result = await analyzeLeadForUser(supabase, userId, { leadId: input.id, source: input.source });
          if (!result.ok) throw apiError(400, result.message ?? "Analiza nu a putut fi realizată. Datele lead-ului nu s-au schimbat.");
          return loadMobileLeadAi(supabase, input.id);
        },
      }),
    ),
  },
});
