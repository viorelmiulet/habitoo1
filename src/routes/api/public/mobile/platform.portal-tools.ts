import { createFileRoute } from "@tanstack/react-router";

import { PortalToolAct, PortalToolActAsk, PortalToolAsk, PortalToolView } from "@/lib/api-schemas/mobile-platform-portals";
import { apiGet, apiPost, apiHandlers } from "@/lib/api-route";
import { phoneLinkBase } from "@/lib/mobile-links";

export const Route = createFileRoute("/api/public/mobile/platform/portal-tools")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePlatformPortalTool",
        summary:
          "Un ecran al uneltelor de portaluri din SuperAdmin: „Portaluri” pe agenție, „Portaluri cu feed”, „Portaluri API”, jurnalul cererilor, „Setări portaluri”, „Jurnal portaluri” sau „Importuri IMMOFLUX”, cu rândurile, întrebările și formularul cerut. Secretele salvate nu se întorc, numai dacă sunt setate. Doar superadmin.",
        input: PortalToolAsk,
        output: PortalToolView,
        handler: async ({ input, supabase, request }) => {
          const m = await import("@/lib/mobile-platform-portals.server");
          return m.mobilePlatformPortalTool(supabase, phoneLinkBase(request), input);
        },
      }),
      apiPost({
        name: "actMobilePlatformPortalTool",
        summary:
          "O acțiune dintr-un ecran al uneltelor de portaluri, cu regulile și jurnalul paginii de pe site: activare, configurare, deconectare, chei, webhook, date demo, setări, adăugare, editare și ștergere de portal. Acțiunile cu întrebare cer `confirmed`; ștergerea cere și identificatorul scris. O cheie nouă vine o singură dată, în `secret`. Doar superadmin.",
        input: PortalToolActAsk,
        output: PortalToolAct,
        handler: async ({ input, supabase, userId, request }) => {
          const m = await import("@/lib/mobile-platform-portals.server");
          return m.mobilePlatformPortalToolAct(supabase, userId, phoneLinkBase(request), input);
        },
      }),
    ),
  },
});
