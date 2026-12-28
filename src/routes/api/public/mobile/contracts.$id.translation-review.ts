import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost } from "@/lib/api-route";
import { ContractReview } from "@/lib/api-schemas/mobile";

export const Route = createFileRoute("/api/public/mobile/contracts/$id/translation-review")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "setMobileContractTranslationReview",
        summary: "Bifa „Am verificat traducerea” a unui contract bilingv aflat în ciornă, ca pe site.",
        input: z.object({ id: z.uuid(), verified: z.boolean() }),
        output: ContractReview,
        handler: async ({ input, supabase, userId }) => {
          const { mobileContractReview } = await import("@/lib/mobile-contracts.server");
          return mobileContractReview(supabase, userId, input.id, input.verified);
        },
      }),
    ),
  },
});
