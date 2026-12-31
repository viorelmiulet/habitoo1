import { createFileRoute } from "@tanstack/react-router";

import { CollaborationBlockAsk, CollaborationProposalDetail } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/collaboration/proposals/$id/block")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "setMobileCollaborationBlock",
        summary: "Blochează sau deblochează cealaltă agenție a propunerii (numai administratorul agenției); întoarce discuția la zi.",
        input: CollaborationBlockAsk,
        output: CollaborationProposalDetail,
        handler: async ({ input, supabase, userId }) => {
          const { mobileCollabBlock } = await import("@/lib/mobile-collaboration.server");
          return mobileCollabBlock(supabase, userId, input.id, input.blocked);
        },
      }),
    ),
  },
});
