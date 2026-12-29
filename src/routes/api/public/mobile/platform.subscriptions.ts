import { createFileRoute } from "@tanstack/react-router";

import { PlatformSubscriptions } from "@/lib/api-schemas/mobile-platform";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/subscriptions")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobilePlatformSubscriptions",
        summary: "Cererile de abonament: toate cele în așteptare și cele mai noi rezolvate, cu planul cerut și cel actual. Doar superadmin.",
        output: PlatformSubscriptions,
        handler: async ({ supabase }) => {
          const m = await import("@/lib/mobile-platform.server");
          return m.mobileSubscriptions(supabase);
        },
      }),
    ),
  },
});
