import { createFileRoute } from "@tanstack/react-router";

import { DevelopmentCandidatesAsk, DevelopmentCandidates } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiGet } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/developments/$id/candidates")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileDevelopmentCandidates",
        summary: "Anunțurile agenției care se pot aloca în ansamblu, cu căutare.",
        input: DevelopmentCandidatesAsk,
        output: DevelopmentCandidates,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-developments.server");
          return m.mobileDevelopmentCandidates(supabase, userId, input.id, input.q);
        },
      }),
    ),
  },
});
