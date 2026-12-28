import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/owner-listings/$id/import")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "importMobileOwnerListing",
        summary: "Importă anunțul în portofoliu ca ciornă, doar cu acordul proprietarului confirmat; un anunț deja importat întoarce ciorna existentă.",
        input: z.object({ id: z.uuid(), consent: z.boolean() }),
        output: z.object({ propertyId: z.uuid(), created: z.boolean(), skippedPhotos: z.number() }),
        handler: async ({ input, supabase, userId }) => {
          const { mobileOwnerImport } = await import("@/lib/mobile-owner-listings.server");
          return mobileOwnerImport(supabase, userId, input.id, input.consent);
        },
      }),
    ),
  },
});
