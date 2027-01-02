import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { HubActInput, HubActOutput, HubPortalDetail } from "@/lib/api-schemas/mobile-portal-hub";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { phoneLinkBase } from "@/lib/mobile-links";

export const Route = createFileRoute("/api/public/mobile/portals/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileAgencyPortal",
        summary: "Pagina unui portal din Setări → Portaluri: starea, pașii și textele lui, ce lipsește și butoanele permise pe telefon.",
        input: z.object({ id: z.string().min(1).max(40) }),
        output: HubPortalDetail,
        handler: async ({ input, supabase, userId, request }) => (await import("@/lib/mobile-portal-hub.server")).mobileAgencyPortal({ supabase, userId }, input.id, phoneLinkBase(request)),
      }),
      apiPost({
        name: "setMobileAgencyPortal",
        summary: "Activează pe loc un portal cu activare directă, trimite sau anulează cererea unui portal cu confirmare ori cerere, sau dezactivează portalul după confirmare.",
        input: HubActInput,
        output: HubActOutput,
        handler: async ({ input, supabase, userId, request }) => (await import("@/lib/mobile-portal-hub.server")).mobileAgencyPortalAct({ supabase, userId }, input, phoneLinkBase(request)),
      }),
    ),
  },
});
