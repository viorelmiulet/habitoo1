import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/owner-listings/$id/approach")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "draftMobileOwnerApproach",
        summary: "Ciorna AI a mesajului de abordare pentru proprietar, cu regulile și creditele de pe site. Nu trimite nimic.",
        input: z.object({ id: z.uuid() }),
        output: z.object({ text: z.string() }),
        handler: async ({ input, supabase, userId, request }) => {
          await (await import("@/lib/ai-consent.server")).assertMobileAiConsent(request, supabase, userId);
          const { mobileOwnerApproach } = await import("@/lib/mobile-owner-listings.server");
          return mobileOwnerApproach(supabase, userId, input.id);
        },
      }),
    ),
  },
});
