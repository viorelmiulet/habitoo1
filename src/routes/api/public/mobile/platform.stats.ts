import { createFileRoute } from "@tanstack/react-router";

import { PlatformStats } from "@/lib/api-schemas/mobile-platform-admin";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/stats")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePlatformStats",
        summary: "Cifrele principale din „Stare agenții” și „Dashboard global”. O parte care nu se poate citi arată „–”. Doar superadmin.",
        output: PlatformStats,
        handler: async ({ supabase }) => {
          const m = await import("@/lib/mobile-platform-admin.server");
          return m.mobilePlatformStats(supabase);
        },
      }),
    ),
  },
});
