import { createFileRoute } from "@tanstack/react-router";

import { BulkState, BulkStateInput } from "@/lib/api-schemas/mobile-portal-hub";
import { apiHandlers, apiPost } from "@/lib/api-route";
import { phoneLinkBase } from "@/lib/mobile-links";

export const Route = createFileRoute("/api/public/mobile/portal-bulk/state")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "getMobilePortalBulkState",
        summary: "Numerele ferestrei de grup pentru anunțurile alese: ce se schimbă pe fiecare portal, ce este deja făcut și ce se omite. Nu schimbă nimic.",
        input: BulkStateInput,
        output: BulkState,
        handler: async ({ input, supabase, userId, request }) => (await import("@/lib/mobile-portal-hub.server")).mobileBulkState({ supabase, userId }, input, phoneLinkBase(request)),
      }),
    ),
  },
});
