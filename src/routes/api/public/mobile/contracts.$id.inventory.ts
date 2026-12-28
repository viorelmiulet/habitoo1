import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPut } from "@/lib/api-route";
import { ContractInventoryAsk } from "@/lib/api-schemas/mobile";

export const Route = createFileRoute("/api/public/mobile/contracts/$id/inventory")({
  server: {
    handlers: apiHandlers(
      apiPut({
        name: "updateMobileContractInventory",
        summary: "Salvează inventarul unui contract în lucru, după regula de pe site: doar cât contractul e ciornă și are anexa de inventar.",
        input: ContractInventoryAsk,
        output: z.object({ ok: z.boolean() }),
        handler: async ({ input, supabase, userId }) => {
          const server = await import("@/lib/mobile-contract-new.server");
          return server.mobileContractInventory(supabase, userId, input.id, input.items);
        },
      }),
    ),
  },
});
