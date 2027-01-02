import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { ReservationFormInfo } from "@/lib/api-schemas/mobile";

export const Route = createFileRoute("/api/public/mobile/reservation-form")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileReservationForm",
        summary: "Formularul „Contract de rezervare”: șabloanele, pașii cu secțiunile, opțiunile și valorile implicite de pe site; cu o proprietate sau un lead, ce completează proprietatea vine completat.",
        input: z.object({ propertyId: z.uuid().optional(), leadId: z.uuid().optional(), knows: z.array(z.string().max(40)).max(20).optional() }),
        output: ReservationFormInfo,
        handler: async ({ input, supabase, userId }) => {
          const server = await import("@/lib/mobile-reservation.server");
          return server.mobileReservationForm(supabase, userId, input);
        },
      }),
    ),
  },
});
