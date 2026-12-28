import { createFileRoute } from "@tanstack/react-router";

import { AcpAsk, AcpDone, AcpReportAsk, AcpReports } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/acp/$id/reports")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileAcpReports",
        summary: "Rapoartele PDF ale analizei și versiunile pentru care se poate genera unul.",
        input: AcpAsk,
        output: AcpReports,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-acp.server");
          return m.mobileAcpReports(supabase, userId, input.id);
        },
      }),
      apiPost({
        name: "generateMobileAcpReport",
        summary: "Generează raportul PDF al versiunii alese, cu generatorul site-ului.",
        input: AcpReportAsk,
        output: AcpDone,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-acp.server");
          return m.mobileAcpReport(supabase, userId, input);
        },
      }),
    ),
  },
});
