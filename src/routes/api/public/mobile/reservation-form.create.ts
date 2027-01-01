import { createFileRoute } from "@tanstack/react-router";

import { apiHandlers, apiPost } from "@/lib/api-route";
import { ContractCreated, ReservationDraft } from "@/lib/api-schemas/mobile";

export const Route = createFileRoute("/api/public/mobile/reservation-form/create")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "createMobileReservation",
        summary: "Creează contractul de rezervare cu funcția de pe site; aceeași cerere retrimisă întoarce același contract.",
        input: ReservationDraft,
        output: ContractCreated,
        handler: async ({ input, supabase, userId, request }) => {
          // Numai un contract în două limbi trimite text la traducere.
          if (input.secondLanguage) await (await import("@/lib/ai-consent.server")).assertMobileAiConsent(request, supabase, userId);
          const server = await import("@/lib/mobile-reservation.server");
          return server.mobileReservationCreate(supabase, userId, input);
        },
      }),
    ),
  },
});
