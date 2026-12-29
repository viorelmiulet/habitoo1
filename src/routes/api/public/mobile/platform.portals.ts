import { createFileRoute } from "@tanstack/react-router";

import { PlatformPortals, PlatformPortalsAsk } from "@/lib/api-schemas/mobile-platform-admin";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { phoneLinkBase } from "@/lib/mobile-links";

export const Route = createFileRoute("/api/public/mobile/platform/portals")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobilePlatformPortalRequests",
        summary: "Cererile de activare a portalurilor, cu agenția și portalul, pe pagini. Fără date de conectare. Doar superadmin.",
        input: PlatformPortalsAsk,
        output: PlatformPortals,
        handler: async ({ input, supabase, request }) => {
          const m = await import("@/lib/mobile-platform-admin.server");
          return m.mobilePlatformPortals(supabase, phoneLinkBase(request), input);
        },
      }),
    ),
  },
});
