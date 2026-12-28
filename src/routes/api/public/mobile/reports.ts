import { createFileRoute } from "@tanstack/react-router";

import { Reports, ReportsAsk } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/reports")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileReports",
        summary: "Rapoarte → Rezumat: aceleași perioade, filtre și cifre ca pe site, din datele pe care le vede cel care cere.",
        input: ReportsAsk,
        output: Reports,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-results.server");
          return m.mobileReports(supabase, userId, input);
        },
      }),
    ),
  },
});
