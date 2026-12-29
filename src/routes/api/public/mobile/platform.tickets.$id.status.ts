import { createFileRoute } from "@tanstack/react-router";

import { PlatformTicketStatus, PlatformTicketStatusAsk } from "@/lib/api-schemas/mobile-platform-admin";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/tickets/$id/status")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "setMobilePlatformTicketStatus",
        summary: "Schimbă starea unui tichet, cu notificarea și jurnalul de pe site. Aceeași stare nu schimbă și nu anunță nimic. Doar superadmin.",
        input: PlatformTicketStatusAsk,
        output: PlatformTicketStatus,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-platform-admin.server");
          return m.mobilePlatformTicketStatus(supabase, userId, input);
        },
      }),
    ),
  },
});
