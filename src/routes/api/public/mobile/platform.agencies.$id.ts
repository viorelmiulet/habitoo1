import { createFileRoute } from "@tanstack/react-router";

import { PlatformAgency, PlatformAgencyAsk, PlatformAgencyChange, PlatformAgencyChangeAsk } from "@/lib/api-schemas/mobile-platform-admin";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/agencies/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePlatformAgency",
        summary: "Fișa unei agenții: datele firmei, abonamentul, numărul de agenți și de anunțuri, contactul și acțiunile posibile. Doar superadmin.",
        input: PlatformAgencyAsk,
        output: PlatformAgency,
        handler: async ({ input, supabase }) => {
          const m = await import("@/lib/mobile-platform-admin.server");
          return m.mobilePlatformAgency(supabase, input);
        },
      }),
      apiPost({
        name: "changeMobilePlatformAgency",
        summary: "Schimbă planul, prelungește abonamentul, blochează sau deblochează o agenție, cu regulile și jurnalul de pe site. O agenție aflată deja în starea cerută nu se schimbă. Doar superadmin.",
        input: PlatformAgencyChangeAsk,
        output: PlatformAgencyChange,
        handler: async ({ input, supabase }) => {
          const m = await import("@/lib/mobile-platform-admin.server");
          return m.mobilePlatformAgencyChange(supabase, input);
        },
      }),
    ),
  },
});
