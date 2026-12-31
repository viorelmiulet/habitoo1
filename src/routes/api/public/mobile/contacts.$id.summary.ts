import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPost } from "@/lib/api-route";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile/contacts/$id/summary")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "summarizeMobileContact",
        summary: "Rezumatul AI al unui contact, alcătuit doar din propoziții existente în istoricul lui; nu schimbă nimic în fișă.",
        input: z.object({ id: z.uuid() }),
        output: z.object({ summary: z.string() }),
        handler: async ({ input, supabase, userId, request }) => {
          await (await import("@/lib/ai-consent.server")).assertMobileAiConsent(request, supabase, userId);
          await assertMobileOrgActive(userId);
          const { summarizeContactForUser } = await import("@/lib/ai/client-assist/summary.server");
          const result = await summarizeContactForUser(supabase, userId, input.id);
          if (!result.ok) throw apiError(400, result.message);
          return { summary: result.value };
        },
      }),
    ),
  },
});
