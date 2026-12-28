import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { ContractContactPrefill } from "@/lib/api-schemas/mobile";

export const Route = createFileRoute("/api/public/mobile/contract-form/contact")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileContractContact",
        summary: "Contactul ales pentru o parte a contractului: numele, emailul, telefonul și datele din fișa lui care nu sunt numere de act.",
        input: z.object({ id: z.uuid() }),
        output: ContractContactPrefill,
        handler: async ({ input, supabase, userId }) => {
          const server = await import("@/lib/mobile-contract-new.server");
          return server.mobileContractContact(supabase, userId, input.id);
        },
      }),
    ),
  },
});
