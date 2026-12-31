import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { MatchAlertDraft } from "@/lib/api-schemas/mobile";
import { apiError, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/match-alerts/$id/draft")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "prepareMobileMatchAlertDraft",
        summary: "Mesajul pregătit pentru client la o potrivire (ciornă AI sau mesaj simplu). Nu trimite nimic.",
        input: z.object({ id: z.uuid(), regenerate: z.boolean().optional() }),
        output: MatchAlertDraft,
        handler: async ({ input, supabase, userId, request }) => {
          await (await import("@/lib/ai-consent.server")).assertMobileAiConsent(request, supabase, userId);
          const { readAlertDraft } = await import("@/lib/active-matching/alerts.server");
          const draft = await readAlertDraft(supabase, userId, { alertId: input.id, regenerate: input.regenerate });
          if (!draft.ok) throw apiError(404, draft.message ?? "Ciorna nu este disponibilă.");
          return {
            text: draft.text ?? "",
            isAi: draft.isAi === true,
            notice: draft.notice ?? null,
            phone: draft.phone?.trim() || null,
            email: draft.email?.trim() || null,
            subject: draft.subject ?? "",
          };
        },
      }),
    ),
  },
});
