import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost } from "@/lib/api-route";
import { ContractSignHere } from "@/lib/api-schemas/mobile";

export const Route = createFileRoute("/api/public/mobile/contracts/$id/sign-here")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "startMobileContractSigning",
        summary: "„Semnează pe loc”: întoarce linkul de semnare al unei părți nesemnate, cu verificările de la „Trimite la semnat”, fără să trimită emailul cu linkul. Linkul vechi al părții nu mai este valabil.",
        input: z.object({ id: z.uuid(), partyId: z.uuid() }),
        output: ContractSignHere,
        handler: async ({ input, supabase, userId }) => {
          const { mobileContractSignHere } = await import("@/lib/mobile-contracts.server");
          return mobileContractSignHere(supabase, userId, input.id, input.partyId);
        },
      }),
    ),
  },
});
