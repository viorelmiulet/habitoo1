import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { DevelopmentPortals, DevelopmentPortalsSave, DevelopmentPortalsSaved } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { phoneLinkBase } from "@/lib/mobile-links";

export const Route = createFileRoute("/api/public/mobile/developments/$id/portals")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileDevelopmentPortals",
        summary: "Portalurile ansamblului: bife, stări, mesaje, portalul aflat în lucru și starea Storia, ca pe site.",
        input: z.object({ id: z.uuid() }),
        output: DevelopmentPortals,
        handler: async ({ input, supabase, userId, request }) => {
          const m = await import("@/lib/mobile-developments.server");
          return m.mobileDevelopmentPortals(supabase, userId, input.id, phoneLinkBase(request));
        },
      }),
      apiPost({
        name: "saveMobileDevelopmentPortals",
        summary: "Salvează bifele schimbate ale ansamblului; o retragere întoarce întâi întrebarea de confirmat.",
        input: DevelopmentPortalsSave,
        output: DevelopmentPortalsSaved,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-developments.server");
          return m.mobileDevelopmentPortalsSave(supabase, userId, input.id, input.changes, input.confirmed === true);
        },
      }),
    ),
  },
});
