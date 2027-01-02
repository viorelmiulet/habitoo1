import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { Republish, RepublishInput, RepublishStart, RepublishStartInput } from "@/lib/api-schemas/mobile-portal-hub";
import { apiDelete, apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/portal-republish")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileRepublish",
        summary: "Ce ar retrimite „Republică anunțurile” și, când rulează sau s-a terminat o republicare, progresul ei.",
        input: RepublishInput,
        output: Republish,
        handler: async ({ input, supabase, userId }) => (await import("@/lib/mobile-portal-hub.server")).mobileRepublish({ supabase, userId }, input),
      }),
      apiPost({
        name: "startMobileRepublish",
        summary: "Pornește republicarea în fundal, după confirmarea numerelor de pe ecran.",
        input: RepublishStartInput,
        output: RepublishStart,
        handler: async ({ input, supabase, userId }) => (await import("@/lib/mobile-portal-hub.server")).mobileRepublishStart({ supabase, userId }, input),
      }),
      apiDelete({
        name: "stopMobileRepublish",
        summary: "Oprește restul unei republicări blocate.",
        input: z.object({ batchId: z.uuid() }),
        output: z.object({ message: z.string() }),
        handler: async ({ input, supabase, userId }) => (await import("@/lib/mobile-portal-hub.server")).mobileRepublishStop({ supabase, userId }, input),
      }),
    ),
  },
});
