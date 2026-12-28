import { createFileRoute } from "@tanstack/react-router";

import { AcpCreateAsk, AcpCreated, AcpListAsk, AcpPage } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/acp")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileAcp",
        summary: "Analizele comparative pe care le vede agentul, cele mai noi primele, cu căutare după titlu, câte 30.",
        input: AcpListAsk,
        output: AcpPage,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-acp.server");
          return m.mobileAcpList(supabase, userId, input);
        },
      }),
      apiPost({
        name: "createMobileAcp",
        summary: "Creează analiza pentru o proprietate din portofoliu și rulează imediat motorul site-ului; o apăsare repetată primește aceeași analiză.",
        input: AcpCreateAsk,
        output: AcpCreated,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-acp.server");
          return m.mobileAcpCreate(supabase, userId, input);
        },
      }),
    ),
  },
});
