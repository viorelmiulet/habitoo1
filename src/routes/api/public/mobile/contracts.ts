import { createFileRoute } from "@tanstack/react-router";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { ContractList, ContractListAsk } from "@/lib/api-schemas/mobile";

export const Route = createFileRoute("/api/public/mobile/contracts")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileContracts",
        summary: "Contractele pe care apelantul le vede și pe site (agentul pe ale lui, administratorul pe ale agenției), cu căutare după titlu și filtre după tip și stare.",
        input: ContractListAsk,
        output: ContractList,
        handler: async ({ input, supabase, userId }) => {
          const { mobileContracts } = await import("@/lib/mobile-contracts.server");
          return mobileContracts(supabase, userId, input);
        },
      }),
    ),
  },
});
