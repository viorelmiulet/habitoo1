import { createFileRoute } from "@tanstack/react-router";

import { AcpForm, AcpFormAsk } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/acp/form")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileAcpForm",
        summary: "„Analiză nouă”: proprietățile de ales, cu rândurile lor, și sursele de comparabile de pe site.",
        input: AcpFormAsk,
        output: AcpForm,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-acp.server");
          return m.mobileAcpForm(supabase, userId, input);
        },
      }),
    ),
  },
});
