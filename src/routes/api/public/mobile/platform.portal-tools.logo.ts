import { createFileRoute } from "@tanstack/react-router";

import { PortalLogoStart, PortalLogoStartAsk } from "@/lib/api-schemas/mobile-platform-portals";
import { apiPost, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/portal-tools/logo")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "startMobilePlatformPortalLogo",
        summary: "Pregătește încărcarea siglei unui portal: întoarce adresa la care telefonul trimite imaginea aleasă din galerie. Doar superadmin.",
        input: PortalLogoStartAsk,
        output: PortalLogoStart,
        handler: async ({ input, supabase }) => {
          const m = await import("@/lib/mobile-platform-portals.server");
          return m.mobilePlatformPortalLogoStart(supabase, input);
        },
      }),
    ),
  },
});
