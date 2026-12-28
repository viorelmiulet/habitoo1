import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { ContractDetail } from "@/lib/api-schemas/mobile";

export const Route = createFileRoute("/api/public/mobile/contracts/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileContract",
        summary: "Fișa unui contract: datele principale, părțile cu starea semnăturii, a doua limbă și textul pentru citire. Fără date de act.",
        input: z.object({ id: z.uuid() }),
        output: ContractDetail,
        handler: async ({ input, supabase, userId }) => {
          const { mobileContract } = await import("@/lib/mobile-contracts.server");
          return mobileContract(supabase, userId, input.id);
        },
      }),
    ),
  },
});
