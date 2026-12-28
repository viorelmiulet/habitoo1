import { createFileRoute } from "@tanstack/react-router";

import { AgencySettings, AgencySettingsSaveAsk, AgencySettingsSaved } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/agency-settings")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileAgencySettings",
        summary: "Datele agenției, contactul, sigla și seriile de numerotare a contractelor; doar pentru administratorul agenției. Fără chei, tokenuri sau date de plată.",
        output: AgencySettings,
        handler: async ({ supabase, userId }) => {
          const m = await import("@/lib/mobile-admin.server");
          return m.mobileAgencySettings(supabase, userId);
        },
      }),
      apiPost({
        name: "saveMobileAgencySettings",
        summary: "Salvează câmpurile schimbate, sigla încărcată și seriile schimbate, cu validările de pe site; drepturile din baza de date decid.",
        input: AgencySettingsSaveAsk,
        output: AgencySettingsSaved,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-admin.server");
          return m.mobileAgencySettingsSave(supabase, userId, input);
        },
      }),
    ),
  },
});
