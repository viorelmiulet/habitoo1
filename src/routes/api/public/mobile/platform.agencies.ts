import { createFileRoute } from "@tanstack/react-router";

import { PlatformAgencies, PlatformAgenciesAsk } from "@/lib/api-schemas/mobile-platform-admin";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/agencies")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobilePlatformAgencies",
        summary: "Agențiile platformei, pe pagini, cu căutare și filtru (active, în probă, expirate, blocate). Doar superadmin.",
        input: PlatformAgenciesAsk,
        output: PlatformAgencies,
        handler: async ({ input, supabase }) => {
          const m = await import("@/lib/mobile-platform-admin.server");
          return m.mobilePlatformAgencies(supabase, input);
        },
      }),
    ),
  },
});
