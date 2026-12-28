import { createFileRoute } from "@tanstack/react-router";

import { CommissionForm, CommissionFormAsk } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/commissions/form")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileCommissionForm",
        summary: "Formularul unui comision: gol, precompletat dintr-un contract sau dintr-o proprietate, ori cu valorile unui comision salvat.",
        input: CommissionFormAsk,
        output: CommissionForm,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-results.server");
          return m.mobileCommissionForm(supabase, userId, input);
        },
      }),
    ),
  },
});
