import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { MatchAlertStatus } from "@/lib/api-schemas/mobile";
import { apiError, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/match-alerts/$id")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "setMobileMatchAlertStatus",
        summary: "Marchează o potrivire ca trimisă, ignorată sau din nou nouă; „trimis” adaugă activitatea în istoricul clientului.",
        input: z.object({ id: z.uuid(), status: MatchAlertStatus }),
        output: z.object({ id: z.uuid(), status: MatchAlertStatus }),
        handler: async ({ input, supabase, userId }) => {
          const { changeAlertStatus } = await import("@/lib/active-matching/alerts.server");
          const result = await changeAlertStatus(supabase, userId, { alertId: input.id, status: input.status });
          if (!result.ok) throw apiError(404, result.message ?? "Alerta nu este disponibilă.");
          return { id: input.id, status: input.status };
        },
      }),
    ),
  },
});
