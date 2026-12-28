import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { CollaborationClients } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/collaboration/clients")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileCollaborationClients",
        summary: "Contactele și lead-urile deschise ale agentului, pentru alegerea clientului propus.",
        input: z.object({ q: z.string().trim().max(80).optional() }),
        output: CollaborationClients,
        handler: async ({ input, supabase, userId }) => {
          const { mobileCollabClients } = await import("@/lib/mobile-collaboration.server");
          return mobileCollabClients(supabase, userId, input.q);
        },
      }),
    ),
  },
});
