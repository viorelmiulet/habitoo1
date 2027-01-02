import { createFileRoute } from "@tanstack/react-router";

import { AgencyAct, AgencyActAsk, AgencyCard, AgencyCardAsk } from "@/lib/api-schemas/mobile-platform-control";
import { apiGet, apiPost, apiHandlers } from "@/lib/api-route";
import { phoneLinkBase } from "@/lib/mobile-links";

export const Route = createFileRoute("/api/public/mobile/platform/agencies/$id/card")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePlatformAgencyCard",
        summary: "Restul fișei unei agenții din SuperAdmin: echipa, starea portalurilor (fără date de acces), activitatea recentă, comutatoarele, creditele AI bonus, acțiunile cu întrebările lor și formularul de editare. Doar superadmin.",
        input: AgencyCardAsk,
        output: AgencyCard,
        handler: async ({ input, supabase, userId, request }) => {
          const m = await import("@/lib/mobile-platform-control.server");
          return m.mobilePlatformAgencyCard(supabase, userId, phoneLinkBase(request), input);
        },
      }),
      apiPost({
        name: "actMobilePlatformAgency",
        summary: "Aprobă, arhivează sau reactivează o agenție, o lasă fără termen, o ascunde din lista publică, pornește sau oprește funcțiile AI, schimbă creditele AI bonus, reface datele demo ori îi salvează datele, cu regulile și jurnalul de pe site. Acțiunile cu întrebare cer `confirmed`. Doar superadmin.",
        input: AgencyActAsk,
        output: AgencyAct,
        handler: async ({ input, supabase, userId, request }) => {
          const m = await import("@/lib/mobile-platform-control.server");
          return m.mobilePlatformAgencyAct(supabase, userId, phoneLinkBase(request), input);
        },
      }),
    ),
  },
});
