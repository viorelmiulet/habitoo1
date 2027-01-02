import { createFileRoute } from "@tanstack/react-router";

import { Done, PortalRef, PortalSendInput, ScheduleInput } from "@/lib/api-schemas/mobile-portal-hub";
import { apiDelete, apiHandlers, apiPost, apiPut } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/properties/$id/portals/schedule")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "scheduleMobilePortalPublish",
        summary: "Programează publicarea anunțului pe un portal, la data și ora României; o programare existentă se mută la ora nouă.",
        input: ScheduleInput,
        output: Done,
        handler: async ({ input, supabase, userId }) => (await import("@/lib/mobile-portal-hub.server")).mobileSchedulePortal({ supabase, userId }, input),
      }),
      apiDelete({
        name: "cancelMobilePortalSchedule",
        summary: "Anulează programarea publicării pe un portal.",
        input: PortalRef,
        output: Done,
        handler: async ({ input, supabase, userId }) => (await import("@/lib/mobile-portal-hub.server")).mobileCancelSchedule({ supabase, userId }, input),
      }),
      apiPut({
        name: "sendMobilePropertyPortal",
        summary: "„Publică acum” pe o programare sau „Retrimite” pe un anunț refuzat: trimite anunțul în coada de publicare pentru un singur portal.",
        input: PortalSendInput,
        output: Done,
        handler: async ({ input, supabase, userId }) => (await import("@/lib/mobile-portal-hub.server")).mobilePortalSend({ supabase, userId }, input),
      }),
    ),
  },
});
