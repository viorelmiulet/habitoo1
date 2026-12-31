import { createFileRoute } from "@tanstack/react-router";

import { Studio, StudioStartAsk, StudioStarted } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/studio")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileStudio",
        summary: "Studio AI: operațiile cu indicațiile și costul lor, creditele rămase și rezultatele agenției, cu regulile de pe site.",
        output: Studio,
        handler: async ({ supabase, userId }) => {
          const m = await import("@/lib/mobile-media.server");
          return m.mobileStudio(supabase, userId);
        },
      }),
      apiPost({
        name: "startMobileStudio",
        summary: "Pornește o generare Studio AI cu regulile, modelele și costul de pe site; aceeași cheie de cerere nu pornește și nu costă a doua oară.",
        input: StudioStartAsk,
        output: StudioStarted,
        handler: async ({ input, supabase, userId, request }) => {
          await (await import("@/lib/ai-consent.server")).assertMobileAiConsent(request, supabase, userId);
          const m = await import("@/lib/mobile-media.server");
          return m.mobileStudioStart(supabase, userId, input);
        },
      }),
    ),
  },
});
