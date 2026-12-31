import { createFileRoute } from "@tanstack/react-router";

import { apiPost, apiHandlers } from "@/lib/api-route";
import { ContractCreated, ContractDraft } from "@/lib/api-schemas/mobile";

export const Route = createFileRoute("/api/public/mobile/contract-form/create")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "createMobileContract",
        summary: "Creează contractul cu funcția de pe site. Cu a doua limbă, traducerea se face înainte de salvare; aceeași cerere retrimisă întoarce același contract.",
        input: ContractDraft,
        output: ContractCreated,
        handler: async ({ input, supabase, userId, request }) => {
          // Numai un contract în două limbi trimite text la traducere.
          if ((input as { secondLanguage?: string | null }).secondLanguage) await (await import("@/lib/ai-consent.server")).assertMobileAiConsent(request, supabase, userId);
          const server = await import("@/lib/mobile-contract-new.server");
          return server.mobileContractCreate(supabase, userId, input);
        },
      }),
    ),
  },
});
