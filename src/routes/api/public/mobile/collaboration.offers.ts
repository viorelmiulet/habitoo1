import { createFileRoute } from "@tanstack/react-router";

import { CollaborationOfferFilters, CollaborationOfferPage } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/collaboration/offers")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileCollaborationOffers",
        summary: "Ofertele partenere, cu filtrele și sortarea de pe site, câte 24.",
        input: CollaborationOfferFilters,
        output: CollaborationOfferPage,
        handler: async ({ input, supabase, userId }) => {
          const { mobileCollabOffers } = await import("@/lib/mobile-collaboration.server");
          return mobileCollabOffers(supabase, userId, input);
        },
      }),
    ),
  },
});
