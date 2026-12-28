import { createFileRoute } from "@tanstack/react-router";

import { AcpAsk, AcpDetail, AcpDone } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/acp/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileAcp",
        summary: "Rezultatul unei analize: valori, încredere, explicații și comparabile, scrise de server ca pe site.",
        input: AcpAsk,
        output: AcpDetail,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-acp.server");
          return m.mobileAcp(supabase, userId, input.id);
        },
      }),
      apiPost({
        name: "rerunMobileAcp",
        summary: "Recalculează analiza, păstrând deciziile manuale, după regulile site-ului.",
        input: AcpAsk,
        output: AcpDone,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-acp.server");
          return m.mobileAcpRerun(supabase, userId, input.id);
        },
      }),
    ),
  },
});
