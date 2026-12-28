import { createFileRoute } from "@tanstack/react-router";

import { CommissionSaveAsk, CommissionsAsk, CommissionsPage, ResultSaved } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/commissions")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileCommissions",
        summary: "Comisioanele pe care le vede cel care cere (agentul pe ale lui, administratorul pe ale agenției), cu filtrele și totalurile site-ului, câte 30.",
        input: CommissionsAsk,
        output: CommissionsPage,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-results.server");
          return m.mobileCommissions(supabase, userId, input);
        },
      }),
      apiPost({
        name: "saveMobileCommission",
        summary: "Adaugă sau modifică un comision după regulile site-ului; aceeași cheie trimisă de două ori nu creează două comisioane.",
        input: CommissionSaveAsk,
        output: ResultSaved,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-results.server");
          return m.mobileCommissionSave(supabase, userId, input);
        },
      }),
    ),
  },
});
