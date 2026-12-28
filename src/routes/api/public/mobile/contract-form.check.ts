import { createFileRoute } from "@tanstack/react-router";

import { apiPost, apiHandlers } from "@/lib/api-route";
import { ContractDraft, ContractDraftCheck } from "@/lib/api-schemas/mobile";

export const Route = createFileRoute("/api/public/mobile/contract-form/check")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "checkMobileContractDraft",
        summary: "Verificarea finală a unui contract nou: aceleași verificări ca la creare, fără să se creeze nimic.",
        input: ContractDraft,
        output: ContractDraftCheck,
        handler: async ({ input, supabase, userId }) => {
          const server = await import("@/lib/mobile-contract-new.server");
          return server.mobileContractCheck(supabase, userId, input);
        },
      }),
    ),
  },
});
