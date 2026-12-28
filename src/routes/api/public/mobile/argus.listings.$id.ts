import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { ArgusListingDetail } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/argus/listings/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileArgusListing",
        summary: "Fișa unui anunț Argus: descriere, poze, detalii și linkul original. Fără telefon.",
        input: z.object({ id: z.string().trim().min(1).max(100) }),
        output: ArgusListingDetail,
        handler: async ({ input, supabase, userId, request }) => {
          const core = await import("@/lib/mobile-argus.server");
          return core.mobileArgusListing(supabase, userId, input.id, request);
        },
      }),
    ),
  },
});
