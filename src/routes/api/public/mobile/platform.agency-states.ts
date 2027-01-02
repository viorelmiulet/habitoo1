import { createFileRoute } from "@tanstack/react-router";

import { AgencyStates, AgencyStatesAsk } from "@/lib/api-schemas/mobile-platform-control";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/agency-states")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobilePlatformAgencyStates",
        summary: "Pagina „Stare agenții”: planul, locurile ocupate, abonamentul și istoricul schimbărilor fiecărei agenții, cu căutare după nume sau oraș, pe pagini. Doar superadmin.",
        input: AgencyStatesAsk,
        output: AgencyStates,
        handler: async ({ input, supabase }) => {
          const m = await import("@/lib/mobile-platform-control.server");
          return m.mobilePlatformAgencyStates(supabase, input);
        },
      }),
    ),
  },
});
