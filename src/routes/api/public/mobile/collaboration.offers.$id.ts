import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { CollaborationOfferDetail } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/collaboration/offers/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileCollaborationOffer",
        summary: "Fișa unei oferte partenere: pozele și datele pe care le arată site-ul, plus importul activ al agenției.",
        input: z.object({ id: z.uuid() }),
        output: CollaborationOfferDetail,
        handler: async ({ input, supabase, userId }) => {
          const { mobileCollabOffer } = await import("@/lib/mobile-collaboration.server");
          return mobileCollabOffer(supabase, userId, input.id);
        },
      }),
    ),
  },
});
