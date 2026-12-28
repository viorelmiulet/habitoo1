import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { OwnerPlace } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/owner-places")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileOwnerPlaces",
        summary: "Un nivel din „Localități și zone” pentru Anunțuri particulari: județele, ce e sub un loc ales sau rezultatele unei căutări, cu numărul de anunțuri.",
        input: z.object({ q: z.string().max(80).optional(), parent: z.string().min(2).max(600).optional() }),
        output: z.object({ places: z.array(OwnerPlace) }),
        handler: async ({ input, supabase, userId }) => {
          const { mobileOwnerPlaceList } = await import("@/lib/mobile-owner-listings.server");
          return mobileOwnerPlaceList(supabase, userId, input);
        },
      }),
    ),
  },
});
