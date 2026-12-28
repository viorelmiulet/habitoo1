import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { OwnerListingDetail } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/owner-listings/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileOwnerListing",
        summary: "Fișa unui anunț de la particulari: toate pozele și datele, telefonul unde sursa îl publică, linkul original și ciorna deja importată.",
        input: z.object({ id: z.uuid() }),
        output: OwnerListingDetail,
        handler: async ({ input, supabase, userId }) => {
          const { mobileOwnerListing } = await import("@/lib/mobile-owner-listings.server");
          return mobileOwnerListing(supabase, userId, input.id);
        },
      }),
    ),
  },
});
