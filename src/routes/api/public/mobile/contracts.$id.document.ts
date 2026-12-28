import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost } from "@/lib/api-route";
import { ContractDocument } from "@/lib/api-schemas/mobile";

export const Route = createFileRoute("/api/public/mobile/contracts/$id/document")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "openMobileContractDocument",
        summary: "Adresa temporară (10 minute) a PDF-ului: documentul semnat, altfel PDF-ul curent generat ca pe site.",
        input: z.object({ id: z.uuid() }),
        output: ContractDocument,
        handler: async ({ input, supabase, userId }) => {
          const { mobileContractDocument } = await import("@/lib/mobile-contracts.server");
          return mobileContractDocument(supabase, userId, input.id);
        },
      }),
    ),
  },
});
