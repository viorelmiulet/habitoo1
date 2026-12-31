import { createFileRoute } from "@tanstack/react-router";

import { apiPost, apiHandlers } from "@/lib/api-route";
import { ContractIdentityScan, ContractIdentityScanAsk } from "@/lib/api-schemas/mobile";

export const Route = createFileRoute("/api/public/mobile/contract-form/identity-scan")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "scanMobileContractIdentity",
        summary: "Citește actul de identitate din fotografii, cu aceeași citire ca pe site. Fotografiile rămân doar în memoria cererii; nimic nu se salvează.",
        input: ContractIdentityScanAsk,
        output: ContractIdentityScan,
        handler: async ({ input, supabase, userId, request }) => {
          await (await import("@/lib/ai-consent.server")).assertMobileAiConsent(request, supabase, userId);
          const server = await import("@/lib/mobile-contract-new.server");
          return server.mobileContractScan(supabase, userId, input);
        },
      }),
    ),
  },
});
