import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { ArgusContact } from "@/lib/api-schemas/mobile";
import { apiPost, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/argus/listings/$id/contact")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "getMobileArgusContact",
        summary: "Telefoanele proprietarului unui anunț Argus; se cer doar la apăsarea agentului.",
        input: z.object({ id: z.string().trim().min(1).max(100) }),
        output: ArgusContact,
        handler: async ({ input, supabase, userId, request }) => {
          const core = await import("@/lib/mobile-argus.server");
          return core.mobileArgusContact(supabase, userId, input.id, request);
        },
      }),
    ),
  },
});
