import { createFileRoute } from "@tanstack/react-router";

import { OwnerListingFilters, OwnerListingPage } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/owner-listings")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileOwnerListings",
        summary: "Anunțuri particulari (MAP Habitoo): o pagină filtrată și sortată ca pe site, cu totalul și anunțurile noi de azi.",
        input: OwnerListingFilters,
        output: OwnerListingPage,
        handler: async ({ input, supabase, userId }) => {
          const { mobileOwnerListingsPage } = await import("@/lib/mobile-owner-listings.server");
          return mobileOwnerListingsPage(supabase, userId, input);
        },
      }),
    ),
  },
});
