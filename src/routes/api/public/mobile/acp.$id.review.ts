import { createFileRoute } from "@tanstack/react-router";

import { AcpAsk, AcpDone } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/acp/$id/review")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "reviewMobileAcpComparables",
        summary: "Verificarea AI a comparabilelor folosite, cu regula și costul de pe site; o cerere repetată nu consumă a doua oară.",
        input: AcpAsk,
        output: AcpDone,
        handler: async ({ input, supabase, userId, request }) => {
          await (await import("@/lib/ai-consent.server")).assertMobileAiConsent(request, supabase, userId);
          const m = await import("@/lib/mobile-acp.server");
          return m.mobileAcpReview(supabase, userId, input.id);
        },
      }),
    ),
  },
});
