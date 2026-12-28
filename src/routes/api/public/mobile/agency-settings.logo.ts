import { createFileRoute } from "@tanstack/react-router";

import { AgencyLogoStart } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/agency-settings/logo")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "startMobileAgencyLogo",
        summary: "Pregătește încărcarea siglei agenției: întoarce adresa la care telefonul trimite fișierul JPEG; doar pentru administrator.",
        output: AgencyLogoStart,
        handler: async ({ supabase, userId }) => {
          const m = await import("@/lib/mobile-admin.server");
          return m.mobileAgencyLogoStart(supabase, userId);
        },
      }),
    ),
  },
});
