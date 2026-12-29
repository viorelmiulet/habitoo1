import { createFileRoute } from "@tanstack/react-router";

import { PlatformUsers, PlatformUsersAsk } from "@/lib/api-schemas/mobile-platform-admin";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/users")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobilePlatformUsers",
        summary: "Utilizatorii platformei, pe pagini, cu căutare: rol, agenție și ultima intrare. Fără parole. Doar superadmin.",
        input: PlatformUsersAsk,
        output: PlatformUsers,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-platform-admin.server");
          return m.mobilePlatformUsers(supabase, userId, input);
        },
      }),
    ),
  },
});
