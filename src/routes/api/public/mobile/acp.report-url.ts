import { createFileRoute } from "@tanstack/react-router";

import { AcpReportUrl, AcpReportUrlAsk } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/acp/report-url")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "getMobileAcpReportUrl",
        summary: "Adresa temporară (10 minute) a PDF-ului unui raport, pentru deschidere sau distribuire.",
        input: AcpReportUrlAsk,
        output: AcpReportUrl,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-acp.server");
          return m.mobileAcpReportUrl(supabase, userId, input.reportId);
        },
      }),
    ),
  },
});
