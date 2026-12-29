import { createFileRoute } from "@tanstack/react-router";

import { PlatformHome } from "@/lib/api-schemas/mobile-platform";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { phoneLinkBase } from "@/lib/mobile-links";

export const Route = createFileRoute("/api/public/mobile/platform")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePlatformHome",
        summary: "Acasă pentru administratorul de platformă: cererile de înscriere și de abonament în așteptare, tichetele nerezolvate și adresele paginilor SuperAdmin. Doar superadmin.",
        output: PlatformHome,
        handler: async ({ supabase, request }) => {
          const m = await import("@/lib/mobile-platform.server");
          return m.mobilePlatformHome(supabase, phoneLinkBase(request));
        },
      }),
    ),
  },
});
