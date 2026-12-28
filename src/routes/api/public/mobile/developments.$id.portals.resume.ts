import { createFileRoute } from "@tanstack/react-router";

import { DevelopmentResumeAsk, DevelopmentStarted } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/developments/$id/portals/resume")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "resumeMobileDevelopmentPortal",
        summary: "Reia unitățile rămase pe un portal deja bifat, după confirmare; unitățile bifate nu se retrimit.",
        input: DevelopmentResumeAsk,
        output: DevelopmentStarted,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-developments.server");
          return m.mobileDevelopmentResume(supabase, userId, input.id, input.portalKey, input.confirm);
        },
      }),
    ),
  },
});
