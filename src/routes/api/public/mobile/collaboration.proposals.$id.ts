import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { CollaborationProposalDetail } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/collaboration/proposals/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileCollaborationProposal",
        summary: "O propunere a agenției, cu discuția ei și stările care se pot alege.",
        input: z.object({ id: z.uuid() }),
        output: CollaborationProposalDetail,
        handler: async ({ input, userId }) => {
          const { mobileCollabThread } = await import("@/lib/mobile-collaboration.server");
          return mobileCollabThread(userId, input.id);
        },
      }),
    ),
  },
});
