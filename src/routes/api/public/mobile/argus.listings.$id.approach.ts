import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiPost, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/argus/listings/$id/approach")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "draftMobileArgusApproach",
        summary: "Ciorna AI a mesajului de abordare pentru un anunț Argus, cu regulile și creditele de pe site. Nu trimite nimic.",
        input: z.object({ id: z.string().trim().min(1).max(100) }),
        output: z.object({ text: z.string() }),
        handler: async ({ input, supabase, userId, request }) => {
          await (await import("@/lib/ai-consent.server")).assertMobileAiConsent(request, supabase, userId);
          const core = await import("@/lib/mobile-argus.server");
          return core.mobileArgusApproach(supabase, userId, input.id);
        },
      }),
    ),
  },
});
