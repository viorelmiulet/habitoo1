import { createFileRoute } from "@tanstack/react-router";

import { CommissionAsk, CommissionDetail, CommissionStatusAsk, ResultDone } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/commissions/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileCommission",
        summary: "Fișa unui comision, cu sumele în moneda în care a fost salvat și cu stările pe care le poate primi.",
        input: CommissionAsk,
        output: CommissionDetail,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-results.server");
          return m.mobileCommission(supabase, userId, input.id);
        },
      }),
      apiPost({
        name: "setMobileCommissionStatus",
        summary: "Schimbă starea unui comision pe care cel care cere îl poate modifica; data încasării rămâne doar la „Încasat”.",
        input: CommissionStatusAsk,
        output: ResultDone,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-results.server");
          return m.mobileCommissionStatus(supabase, userId, input);
        },
      }),
    ),
  },
});
