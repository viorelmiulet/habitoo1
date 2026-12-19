import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { LeadAi } from "@/lib/api-schemas/mobile";
import { apiError, apiHandlers, apiPost } from "@/lib/api-route";
import { leadRequestProblem } from "@/lib/mobile-ai";
import { loadMobileLeadAi } from "@/lib/mobile-ai.server";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile/leads/$id/ai/request")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "confirmMobileLeadRequest",
        summary: "Salvează în cererea lead-ului propunerile bifate de agent din ultima analiză; valorile vin doar din analiza stocată.",
        input: z.object({ id: z.uuid(), insightId: z.uuid(), fields: z.array(z.string().min(1).max(40)).min(1).max(20) }),
        output: LeadAi,
        handler: async ({ input, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const current = await loadMobileLeadAi(supabase, input.id);
          if (!current.insight || current.insight.id !== input.insightId) throw apiError(409, "Analiza s-a schimbat între timp. Reîncarcă și încearcă din nou.");
          const problem = leadRequestProblem(input.fields, current.insight);
          if (problem) throw apiError(400, problem);
          const { applyLeadRequestForUser } = await import("@/lib/ai/lead-assist/manual.server");
          const result = await applyLeadRequestForUser(supabase, { insightId: input.insightId, fields: input.fields });
          if (!result.ok) throw apiError(400, result.message ?? "Cererea nu a fost salvată.");
          return loadMobileLeadAi(supabase, input.id);
        },
      }),
    ),
  },
});
