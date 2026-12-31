import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { ListingCheck, ListingSuggestions } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { toMobileCheck } from "@/lib/mobile-ai";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile/properties/$id/check")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileListingCheck",
        summary: "Verificarea anunțului după regulile fixe de pe site: nota și ce e de îndreptat. Doar citiri.",
        input: z.object({ id: z.uuid() }),
        output: ListingCheck,
        handler: async ({ input, supabase, userId }) => {
          const { runListingChecks } = await import("@/lib/listing-check/check.server");
          let rows: Awaited<ReturnType<typeof runListingChecks>>;
          try {
            rows = await runListingChecks(supabase as never, userId, [input.id]);
          } catch (problem) {
            // Verificarea refuză cu un mesaj propriu anunțurile care nu sunt ale agentului.
            throw apiError(403, problem instanceof Error && problem.message.length < 200 ? problem.message : "Anunțul nu a putut fi verificat.");
          }
          const row = rows[0];
          if (!row) throw apiError(404, "Proprietatea nu a fost găsită.");
          return toMobileCheck(row);
        },
      }),
      apiPost({
        name: "suggestMobileListing",
        summary: "Sugestii AI pentru anunț, cu aceleași verificări ca pe site; doar propuneri, nimic nu se salvează.",
        input: z.object({ id: z.uuid() }),
        output: ListingSuggestions,
        handler: async ({ input, supabase, userId, request }) => {
          await (await import("@/lib/ai-consent.server")).assertMobileAiConsent(request, supabase, userId);
          await assertMobileOrgActive(userId);
          const { runAiListingSuggestions } = await import("@/lib/listing-check/ai-suggestions.server");
          const result = await runAiListingSuggestions(supabase as never, userId, input.id);
          if (!result.ok) throw apiError(400, result.message);
          const { title, description, fields, questions, price } = result.suggestions;
          return { title, description, fields: fields.map((field) => ({ label: field.label, value: field.value, evidence: field.evidence })), questions, price };
        },
      }),
    ),
  },
});
