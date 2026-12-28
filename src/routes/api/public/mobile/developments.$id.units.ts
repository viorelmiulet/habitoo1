import { createFileRoute } from "@tanstack/react-router";

import { DevelopmentUnitsAsk, DevelopmentUnits } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiGet } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/developments/$id/units")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileDevelopmentUnits",
        summary: "Unitățile ansamblului, câte 24, în ordinea de pe site.",
        input: DevelopmentUnitsAsk,
        output: DevelopmentUnits,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-developments.server");
          return m.mobileDevelopmentUnits(supabase, userId, input.id, input.offset ?? 0);
        },
      }),
    ),
  },
});
