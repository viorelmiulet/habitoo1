import { createFileRoute } from "@tanstack/react-router";

import { StoriaRenew, StoriaRenewInput } from "@/lib/api-schemas/mobile-portal-hub";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/properties/$id/portals/storia-renew")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "setMobileStoriaAutoRenew",
        summary: "Salvează prelungirea automată Storia a anunțului (null = setarea agenției), ca bifa de pe cardul Storia de pe site.",
        input: StoriaRenewInput,
        output: StoriaRenew,
        handler: async ({ input, supabase, userId }) => (await import("@/lib/mobile-portal-hub.server")).mobileStoriaRenew({ supabase, userId }, input),
      }),
    ),
  },
});
