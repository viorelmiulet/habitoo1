import { createFileRoute } from "@tanstack/react-router";

import { apiHandlers, apiPost } from "@/lib/api-route";
import { ReservationCheck, ReservationDraft } from "@/lib/api-schemas/mobile";
import { phoneLinkBase } from "@/lib/mobile-links";

export const Route = createFileRoute("/api/public/mobile/reservation-form/check")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "checkMobileReservation",
        summary: "Previzualizarea și verificarea unui contract de rezervare: textul generat cu funcția de pe site, mesajele pe câmp, echivalentul în lei la cursul BNR și atenționările. Nu creează nimic.",
        input: ReservationDraft,
        output: ReservationCheck,
        handler: async ({ input, supabase, userId, request }) => {
          const server = await import("@/lib/mobile-reservation.server");
          return server.mobileReservationCheck(supabase, userId, input, phoneLinkBase(request));
        },
      }),
    ),
  },
});
