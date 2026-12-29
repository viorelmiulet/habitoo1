import { createFileRoute } from "@tanstack/react-router";

import { PlatformDecisionInput, PlatformRegistration, PlatformRegistrationDecision, PlatformRequestAsk } from "@/lib/api-schemas/mobile-platform";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/registrations/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePlatformRegistration",
        summary: "Detaliile unei cereri de înscriere: solicitantul, firma, starea la ANAF și ce se poate hotărî. Doar superadmin.",
        input: PlatformRequestAsk,
        output: PlatformRegistration,
        handler: async ({ input, supabase }) => {
          const m = await import("@/lib/mobile-platform.server");
          return m.mobileRegistration(supabase, input);
        },
      }),
      apiPost({
        name: "decideMobilePlatformRegistration",
        summary: "Aprobă sau respinge o cerere de înscriere, cu aceleași efecte ca pe site. O cerere deja rezolvată nu se schimbă: răspunsul spune de cine. Doar superadmin.",
        input: PlatformDecisionInput,
        output: PlatformRegistrationDecision,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-platform.server");
          return m.mobileRegistrationDecide(supabase, userId, input);
        },
      }),
    ),
  },
});
