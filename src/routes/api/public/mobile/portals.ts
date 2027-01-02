import { createFileRoute } from "@tanstack/react-router";

import { HubPortalList } from "@/lib/api-schemas/mobile-portal-hub";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { phoneLinkBase } from "@/lib/mobile-links";

export const Route = createFileRoute("/api/public/mobile/portals")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileAgencyPortals",
        summary: "Lista din Setări → Portaluri pentru administratorul agenției: sigle, stare și cum se activează fiecare de pe telefon.",
        output: HubPortalList,
        handler: async ({ supabase, userId, request }) => (await import("@/lib/mobile-portal-hub.server")).mobileAgencyPortals({ supabase, userId }, phoneLinkBase(request)),
      }),
    ),
  },
});
