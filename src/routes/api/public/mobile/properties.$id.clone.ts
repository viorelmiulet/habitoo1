import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";


import { apiHandlers, apiPost } from "@/lib/api-route";

const actions = () => import("@/lib/mobile-property-actions.server");
const ID = z.object({ id: z.uuid() });

export const Route = createFileRoute("/api/public/mobile/properties/$id/clone")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "cloneMobileProperty",
        summary: "Clonează anunțul, cu pozele, documentele și textele lui; fără publicări pe portaluri.",
        input: ID,
        output: z.object({ id: z.string(), reference: z.string().nullable(), message: z.string() }),
        handler: async ({ input, supabase, userId }) => (await actions()).mobileCloneProperty({ supabase, userId }, input.id),
      }),
    ),
  },
});
