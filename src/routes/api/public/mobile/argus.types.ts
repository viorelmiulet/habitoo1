import { createFileRoute } from "@tanstack/react-router";

import { ArgusPropertyTypes } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/argus/types")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileArgusPropertyTypes",
        summary: "Tipurile de proprietate Argus, pentru filtrul „Tip proprietate”.",
        output: ArgusPropertyTypes,
        handler: async ({ supabase, userId, request }) => {
          const core = await import("@/lib/mobile-argus.server");
          return core.mobileArgusPropertyTypes(supabase, userId, request);
        },
      }),
    ),
  },
});
