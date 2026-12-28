import { createFileRoute } from "@tanstack/react-router";

import { AcpDone, AcpOverrideAsk } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/acp/$id/comparable")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "setMobileAcpComparable",
        summary: "Include, exclude sau readuce la automat un comparabil, apoi recalculează analiza.",
        input: AcpOverrideAsk,
        output: AcpDone,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-acp.server");
          return m.mobileAcpOverride(supabase, userId, input);
        },
      }),
    ),
  },
});
