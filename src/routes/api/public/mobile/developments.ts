import { createFileRoute } from "@tanstack/react-router";

import { DevelopmentFilters, DevelopmentPage } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiGet } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/developments")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileDevelopments",
        summary: "Ansamblurile pe care le vede agentul, cu căutare, status și numerele de pe site, câte 24.",
        input: DevelopmentFilters,
        output: DevelopmentPage,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-developments.server");
          return m.mobileDevelopments(supabase, userId, input);
        },
      }),
    ),
  },
});
