import { createFileRoute } from "@tanstack/react-router";

import { DevelopmentAllocateAsk, DevelopmentStarted } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/developments/$id/allocate")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "allocateMobileDevelopmentUnits",
        summary: "Fără confirmare întoarce întrebarea; cu confirmare pornește alocarea anunțurilor alese, iar lucrul continuă pe server.",
        input: DevelopmentAllocateAsk,
        output: DevelopmentStarted,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-developments.server");
          return m.mobileDevelopmentAllocate(supabase, userId, input.id, input.propertyIds, input.confirm);
        },
      }),
    ),
  },
});
