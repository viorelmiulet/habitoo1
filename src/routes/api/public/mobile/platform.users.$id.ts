import { createFileRoute } from "@tanstack/react-router";

import { PlatformUserActive, PlatformUserActiveAsk } from "@/lib/api-schemas/mobile-platform-admin";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/users/$id")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "setMobilePlatformUserActive",
        summary: "Dezactivează sau reactivează un cont, ca pe site, cu rând în jurnalul de audit. Nu schimbă roluri și nu atinge parole. Doar superadmin.",
        input: PlatformUserActiveAsk,
        output: PlatformUserActive,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-platform-admin.server");
          return m.mobilePlatformUserActive(supabase, userId, input);
        },
      }),
    ),
  },
});
