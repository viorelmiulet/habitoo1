import { createFileRoute } from "@tanstack/react-router";

import { ArgusPlaces, ArgusPlacesAsk } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/argus/places")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileArgusPlaces",
        summary: "Județele, localitățile unui județ sau zonele unei localități din nomenclatorul Argus.",
        input: ArgusPlacesAsk,
        output: ArgusPlaces,
        handler: async ({ input, supabase, userId, request }) => {
          const core = await import("@/lib/mobile-argus.server");
          return core.mobileArgusPlaces(supabase, userId, input, request);
        },
      }),
    ),
  },
});
