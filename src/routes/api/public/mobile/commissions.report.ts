import { createFileRoute } from "@tanstack/react-router";

import { CommissionReport, CommissionReportAsk } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/commissions/report")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileCommissionReport",
        summary: "Raportul de comisioane pe perioada aleasă, cu indicatorii, comparațiile și împărțirile site-ului, în moneda de afișare.",
        input: CommissionReportAsk,
        output: CommissionReport,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-results.server");
          return m.mobileCommissionReport(supabase, userId, input);
        },
      }),
    ),
  },
});
