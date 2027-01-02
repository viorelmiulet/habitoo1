import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";


import { ActionNotice } from "@/lib/api-schemas/mobile-property-actions";
import { apiHandlers, apiPost } from "@/lib/api-route";

const actions = () => import("@/lib/mobile-property-actions.server");
const ID = z.object({ id: z.uuid() });

export const Route = createFileRoute("/api/public/mobile/properties/$id/delete")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "deleteMobileProperty",
        summary: "Șterge anunțul după confirmare; retragerile de pe portaluri intră în coadă.",
        input: z.object({ id: z.uuid(), confirmed: z.boolean() }),
        output: ActionNotice.extend({ withdrawals: z.number() }),
        handler: async ({ input, supabase, userId }) => (await actions()).mobileDeleteProperty({ supabase, userId }, input.id, input.confirmed),
      }),
    ),
  },
});
