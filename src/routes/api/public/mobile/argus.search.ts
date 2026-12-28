import { createFileRoute } from "@tanstack/react-router";

import { ArgusPage, ArgusSearchFilters } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/argus/search")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "searchMobileArgusListings",
        summary: "Căutare live la Argus cu filtrele filei de pe site; implicit doar anunțuri de la proprietari. Rezultatele nu se salvează și nu conțin telefoane.",
        input: ArgusSearchFilters,
        output: ArgusPage,
        handler: async ({ input, supabase, userId, request }) => {
          const core = await import("@/lib/mobile-argus.server");
          return core.mobileArgusSearch(supabase, userId, input, request);
        },
      }),
    ),
  },
});
