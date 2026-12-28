import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { ContractPropertyPrefill } from "@/lib/api-schemas/mobile";

export const Route = createFileRoute("/api/public/mobile/contract-form/property")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileContractProperty",
        summary: "Ce completează alegerea unei proprietăți într-un contract nou, ca pe site: chiria, comisionul, datele imobilului și proprietarul din CRM.",
        input: z.object({ id: z.uuid() }),
        output: ContractPropertyPrefill,
        handler: async ({ input, supabase, userId }) => {
          const server = await import("@/lib/mobile-contract-new.server");
          return server.mobileContractProperty(supabase, userId, input.id);
        },
      }),
    ),
  },
});
