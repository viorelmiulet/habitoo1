import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { PromoPosted } from "@/lib/api-schemas/mobile-promotion";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/properties/$id/promotion/facebook")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "postMobilePropertyToFacebook",
        summary: "Postează pe pagina de Facebook a agenției, numai cu confirmarea agentului (`confirmed`).",
        input: z.object({
          id: z.uuid(),
          pageId: z.string().min(1).max(64),
          kind: z.enum(["photos", "poster", "link"]),
          message: z.string().max(60_000),
          photoIds: z.array(z.uuid()).max(10),
          file: z.string().min(1).max(300).optional(),
          confirmed: z.boolean(),
        }),
        output: PromoPosted,
        handler: async ({ input, supabase, userId }) => (await import("@/lib/mobile-promotion.server")).mobileFacebookPost({ supabase, userId }, input),
      }),
    ),
  },
});
