import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { ContractPropertyChoices } from "@/lib/api-schemas/mobile";

export const Route = createFileRoute("/api/public/mobile/contract-form/properties")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileContractProperties",
        summary: "Proprietățile din care se alege la un contract nou: cele mai noi 100 nearhivate pe care apelantul le vede, cu căutare după titlu sau referință.",
        input: z.object({ q: z.string().max(80).optional() }),
        output: ContractPropertyChoices,
        handler: async ({ input, supabase, userId }) => {
          const server = await import("@/lib/mobile-contract-new.server");
          return server.mobileContractProperties(supabase, userId, input.q);
        },
      }),
    ),
  },
});
