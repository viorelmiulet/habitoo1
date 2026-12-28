import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/contracts/$id/cancel")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "cancelMobileContract",
        summary: "Anulează contractul și invalidează linkurile de semnare active; un contract semnat complet sau deja anulat este refuzat.",
        input: z.object({ id: z.uuid() }),
        output: z.object({ ok: z.boolean() }),
        handler: async ({ input, supabase, userId }) => {
          const { mobileContractCancel } = await import("@/lib/mobile-contracts.server");
          return mobileContractCancel(supabase, userId, input.id);
        },
      }),
    ),
  },
});
