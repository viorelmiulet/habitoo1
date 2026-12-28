import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { CollaborationProposalDetail } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/collaboration/proposals/$id/messages")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "postMobileCollaborationMessage",
        summary: "Scrie un mesaj în discuția propunerii; întoarce discuția la zi.",
        input: z.object({ id: z.uuid(), body: z.string().trim().min(1).max(4000) }),
        output: CollaborationProposalDetail,
        handler: async ({ input, userId }) => {
          const { mobileCollabMessage } = await import("@/lib/mobile-collaboration.server");
          return mobileCollabMessage(userId, input.id, input.body);
        },
      }),
    ),
  },
});
