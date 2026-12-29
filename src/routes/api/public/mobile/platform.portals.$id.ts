import { createFileRoute } from "@tanstack/react-router";

import { PlatformPortalDecision, PlatformPortalDecisionAsk } from "@/lib/api-schemas/mobile-platform-admin";
import { apiHandlers, apiPost } from "@/lib/api-route";
import { phoneLinkBase } from "@/lib/mobile-links";

export const Route = createFileRoute("/api/public/mobile/platform/portals/$id")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "decideMobilePlatformPortalRequest",
        summary: "Aprobă sau respinge o cerere de activare, cu efectele de pe site. Un portal care cere date de conectare nu se aprobă de aici. O cerere deja rezolvată nu se schimbă. Doar superadmin.",
        input: PlatformPortalDecisionAsk,
        output: PlatformPortalDecision,
        handler: async ({ input, supabase, userId, request }) => {
          const m = await import("@/lib/mobile-platform-admin.server");
          return m.mobilePlatformPortalDecide(supabase, userId, phoneLinkBase(request), input);
        },
      }),
    ),
  },
});
