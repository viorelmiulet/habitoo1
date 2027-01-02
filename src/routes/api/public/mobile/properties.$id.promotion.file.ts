import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/properties/$id/promotion/file")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "startMobilePromotionFile",
        summary: "Pregătește încărcarea posterului sau a unei fotografii pentru o postare: întoarce adresa la care telefonul trimite fișierul.",
        input: z.object({ id: z.uuid(), kind: z.enum(["png", "jpeg"]) }),
        output: z.object({ path: z.string(), uploadUrl: z.string() }),
        handler: async ({ input, supabase, userId }) => (await import("@/lib/mobile-promotion.server")).mobileStartPromoFile({ supabase, userId }, input.id, input.kind),
      }),
    ),
  },
});
