import { createFileRoute } from "@tanstack/react-router";

import { apiHandlers, apiPost } from "@/lib/api-route";
import { ReservationPropertyAsk, ReservationPropertyFill } from "@/lib/api-schemas/mobile";

export const Route = createFileRoute("/api/public/mobile/reservation-form/property")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "fillMobileReservationProperty",
        summary: "Proprietatea aleasă completează adresa, etajul, camerele și prețul în EUR, cu regula site-ului: ce a scris agentul nu se suprascrie. Nu salvează nimic.",
        input: ReservationPropertyAsk,
        output: ReservationPropertyFill,
        handler: async ({ input, supabase, userId }) => {
          const server = await import("@/lib/mobile-reservation.server");
          return server.mobileReservationProperty(supabase, userId, input);
        },
      }),
    ),
  },
});
