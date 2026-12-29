import { createFileRoute } from "@tanstack/react-router";

import { PlatformDecisionInput, PlatformSubscriptionDecision } from "@/lib/api-schemas/mobile-platform";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/subscriptions/$id")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "decideMobilePlatformSubscription",
        summary: "Activează sau respinge o cerere de abonament, cu aceleași efecte ca pe site (perioada propusă de site, de azi). O cerere deja rezolvată nu se schimbă. Doar superadmin.",
        input: PlatformDecisionInput,
        output: PlatformSubscriptionDecision,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-platform.server");
          return m.mobileSubscriptionDecide(supabase, userId, input);
        },
      }),
    ),
  },
});
