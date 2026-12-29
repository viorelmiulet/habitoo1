import { createFileRoute } from "@tanstack/react-router";

import { PlatformRegistrations } from "@/lib/api-schemas/mobile-platform";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/registrations")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobilePlatformRegistrations",
        summary: "Cererile de înscriere în așteptare, cele mai noi întâi, cu starea firmei la ANAF. Doar superadmin.",
        output: PlatformRegistrations,
        handler: async ({ supabase }) => {
          const m = await import("@/lib/mobile-platform.server");
          return m.mobileRegistrations(supabase);
        },
      }),
    ),
  },
});
