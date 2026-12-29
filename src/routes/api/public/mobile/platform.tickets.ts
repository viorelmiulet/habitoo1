import { createFileRoute } from "@tanstack/react-router";

import { PlatformTickets, PlatformTicketsAsk } from "@/lib/api-schemas/mobile-platform-admin";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/tickets")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobilePlatformTickets",
        summary: "Tichetele de suport ale tuturor agențiilor, deschise sau rezolvate, pe pagini. Doar superadmin.",
        input: PlatformTicketsAsk,
        output: PlatformTickets,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-platform-admin.server");
          return m.mobilePlatformTickets(supabase, userId, input);
        },
      }),
    ),
  },
});
