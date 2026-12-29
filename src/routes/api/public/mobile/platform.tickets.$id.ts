import { createFileRoute } from "@tanstack/react-router";

import { PlatformTicket, PlatformTicketAsk, PlatformTicketReplied, PlatformTicketReplyAsk } from "@/lib/api-schemas/mobile-platform-admin";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/tickets/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePlatformTicket",
        summary: "Conversația unui tichet, cu imaginile atașate ca adrese temporare și stările în care poate fi trecut. Doar superadmin.",
        input: PlatformTicketAsk,
        output: PlatformTicket,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-platform-admin.server");
          return m.mobilePlatformTicket(supabase, userId, input);
        },
      }),
      apiPost({
        name: "replyMobilePlatformTicket",
        summary: "Răspunsul suportului pe un tichet; utilizatorul este anunțat ca la răspunsul de pe site. Aceeași cheie trimisă de două ori nu adaugă două mesaje. Doar superadmin.",
        input: PlatformTicketReplyAsk,
        output: PlatformTicketReplied,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-platform-admin.server");
          return m.mobilePlatformTicketReply(supabase, userId, input);
        },
      }),
    ),
  },
});
