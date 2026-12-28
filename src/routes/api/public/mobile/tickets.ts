import { createFileRoute } from "@tanstack/react-router";

import { TicketCreateAsk, TicketCreated, Tickets } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/tickets")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileTickets",
        summary: "Tichetele de suport pe care le vede cel care cere: ale lui, iar administratorul pe ale agenției, ca pe site.",
        output: Tickets,
        handler: async ({ supabase, userId }) => {
          const m = await import("@/lib/mobile-admin.server");
          return m.mobileTickets(supabase, userId);
        },
      }),
      apiPost({
        name: "createMobileTicket",
        summary: "Deschide un tichet de suport, cu imaginile deja încărcate. Aceeași cheie trimisă de două ori nu deschide două tichete.",
        input: TicketCreateAsk,
        output: TicketCreated,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-admin.server");
          return m.mobileTicketCreate(supabase, userId, input);
        },
      }),
    ),
  },
});
