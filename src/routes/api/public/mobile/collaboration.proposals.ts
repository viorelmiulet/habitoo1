import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { CollaborationProposalAsk, CollaborationProposals } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/collaboration/proposals")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileCollaborationProposals",
        summary: "Propunerile trimise și cererile primite ale agenției, cele mai recente întâi.",
        output: CollaborationProposals,
        handler: async ({ userId }) => {
          const { mobileCollabProposals } = await import("@/lib/mobile-collaboration.server");
          return mobileCollabProposals(userId);
        },
      }),
      apiPost({
        name: "createMobileCollaborationProposal",
        summary: "Propune un client al agentului pe o ofertă parteneră; agenția sursă vede doar numele clientului.",
        input: CollaborationProposalAsk,
        output: z.object({ id: z.uuid() }),
        handler: async ({ input, supabase, userId }) => {
          const { mobileCollabPropose } = await import("@/lib/mobile-collaboration.server");
          return mobileCollabPropose(supabase, userId, input);
        },
      }),
    ),
  },
});
