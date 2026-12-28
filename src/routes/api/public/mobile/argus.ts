import { createFileRoute } from "@tanstack/react-router";

import { ArgusStatus } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/argus")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileArgusStatus",
        summary: "Starea filei Argus pentru agenția apelantului: conectat sau nu, cine îl poate conecta și costul mesajului de abordare. Fără cheie și fără token.",
        output: ArgusStatus,
        handler: async ({ supabase, userId }) => {
          const core = await import("@/lib/mobile-argus.server");
          return core.mobileArgusStatus(supabase, userId);
        },
      }),
    ),
  },
});
