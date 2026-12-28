import { createFileRoute } from "@tanstack/react-router";

import { DevelopmentResyncAsk, DevelopmentResync } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/developments/resync")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "resyncMobileDevelopments",
        summary: "Resincronizarea ansamblurilor: verificarea doar numără, pornirea cere confirmare și folosește cozile existente.",
        input: DevelopmentResyncAsk,
        output: DevelopmentResync,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-developments.server");
          return m.mobileDevelopmentsResync(supabase, userId, input.mode, input.confirm === true);
        },
      }),
    ),
  },
});
