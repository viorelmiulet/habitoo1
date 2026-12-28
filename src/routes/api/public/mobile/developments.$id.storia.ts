import { createFileRoute } from "@tanstack/react-router";

import { DevelopmentStoriaAsk, DevelopmentStarted } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/developments/$id/storia")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "requestMobileDevelopmentStoria",
        summary: "Înscrie publicarea sau retragerea ansamblului pe contul de dezvoltator Storia.",
        input: DevelopmentStoriaAsk,
        output: DevelopmentStarted,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-developments.server");
          return m.mobileDevelopmentStoria(supabase, userId, input.id, input.withdraw, input.confirm === true);
        },
      }),
    ),
  },
});
