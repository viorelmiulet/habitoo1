import { createFileRoute } from "@tanstack/react-router";

import { CollaborationReportAsk, CollaborationReported } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/collaboration/proposals/$id/report")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "reportMobileCollaborationProposal",
        summary: "Raportează propunerea echipei Habitoo, ca tichet cu motivul ales și legătura spre propunere. Aceeași cheie trimisă de două ori deschide un singur tichet.",
        input: CollaborationReportAsk,
        output: CollaborationReported,
        handler: async ({ input, supabase, userId }) => {
          const { mobileCollabReport } = await import("@/lib/mobile-collaboration.server");
          return mobileCollabReport(supabase, userId, input);
        },
      }),
    ),
  },
});
