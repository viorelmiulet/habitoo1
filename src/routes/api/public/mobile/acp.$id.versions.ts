import { createFileRoute } from "@tanstack/react-router";

import { AcpAsk, AcpNewVersion, AcpVersions } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/acp/$id/versions")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileAcpVersions",
        summary: "Versiunile unei analize, cu rândurile de pe site.",
        input: AcpAsk,
        output: AcpVersions,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-acp.server");
          return m.mobileAcpVersions(supabase, userId, input.id);
        },
      }),
      apiPost({
        name: "createMobileAcpVersion",
        summary: "„Recalculează cu date actuale”: o versiune nouă a analizei; cea veche rămâne neschimbată.",
        input: AcpAsk,
        output: AcpNewVersion,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-acp.server");
          return m.mobileAcpNewVersion(supabase, userId, input.id);
        },
      }),
    ),
  },
});
