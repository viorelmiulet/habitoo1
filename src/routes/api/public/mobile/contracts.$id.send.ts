import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost } from "@/lib/api-route";
import { ContractSignLinks } from "@/lib/api-schemas/mobile";

export const Route = createFileRoute("/api/public/mobile/contracts/$id/send")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "sendMobileContractForSignature",
        summary: "Trimite contractul la semnat părților alese, cu verificările de pe site (un contract bilingv cere traducerea verificată), și întoarce linkul fiecărui semnatar.",
        input: z.object({ id: z.uuid(), partyIds: z.array(z.uuid()).min(1).max(6) }),
        output: ContractSignLinks,
        handler: async ({ input, supabase, userId }) => {
          const { mobileContractSend } = await import("@/lib/mobile-contracts.server");
          return mobileContractSend(supabase, userId, input.id, input.partyIds);
        },
      }),
    ),
  },
});
