import { createFileRoute } from "@tanstack/react-router";

import { Ticket, TicketAsk, TicketReplied, TicketReplyAsk } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/tickets/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileTicket",
        summary: "Discuția unui tichet pe care cel care cere îl poate vedea, cu starea lui și imaginile atașate ca adrese temporare.",
        input: TicketAsk,
        output: Ticket,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-admin.server");
          return m.mobileTicket(supabase, userId, input);
        },
      }),
      apiPost({
        name: "replyMobileTicket",
        summary: "Răspunde pe un tichet deschis. Aceeași cheie trimisă de două ori nu adaugă două mesaje.",
        input: TicketReplyAsk,
        output: TicketReplied,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-admin.server");
          return m.mobileTicketReply(supabase, userId, input);
        },
      }),
    ),
  },
});
