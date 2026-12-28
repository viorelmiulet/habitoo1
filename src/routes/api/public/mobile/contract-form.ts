import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { ContractForm } from "@/lib/api-schemas/mobile";

export const Route = createFileRoute("/api/public/mobile/contract-form")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileContractForm",
        summary: "Formularul „Contract nou”: tipurile cu șabloanele și părțile lor, limbile, listele de alegeri și valorile implicite de pe site; cu o proprietate, un contact sau un lead, datele lor vin completate.",
        input: z.object({ propertyId: z.uuid().optional(), contactId: z.uuid().optional(), leadId: z.uuid().optional() }),
        output: ContractForm,
        handler: async ({ input, supabase, userId }) => {
          const server = await import("@/lib/mobile-contract-new.server");
          return server.mobileContractForm(supabase, userId, input);
        },
      }),
    ),
  },
});
