import { createFileRoute } from "@tanstack/react-router";

import { CollaborationImportAsk, CollaborationImportResult } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/collaboration/offers/$id/import")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "importMobileCollaborationOffer",
        summary: "Importă oferta în portofoliul agentului, după confirmare; un import deja făcut de agenție întoarce anunțul existent.",
        input: CollaborationImportAsk,
        output: CollaborationImportResult,
        handler: async ({ input, supabase, userId }) => {
          const { mobileCollabImport } = await import("@/lib/mobile-collaboration.server");
          return mobileCollabImport(supabase, userId, input.id, input.confirm);
        },
      }),
    ),
  },
});
