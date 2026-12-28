import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { CollaborationProposalDetail, CollaborationStatus } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/collaboration/proposals/$id/status")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "setMobileCollaborationProposalStatus",
        summary: "Schimbă starea propunerii, după regulile de pe site; întoarce propunerea la zi.",
        input: z.object({ id: z.uuid(), status: CollaborationStatus }),
        output: CollaborationProposalDetail,
        handler: async ({ input, userId }) => {
          const { mobileCollabStatus } = await import("@/lib/mobile-collaboration.server");
          return mobileCollabStatus(userId, input.id, input.status);
        },
      }),
    ),
  },
});
