import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { PromoPosted } from "@/lib/api-schemas/mobile-promotion";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/properties/$id/promotion/instagram")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "postMobilePropertyToInstagram",
        summary: "Postează pe contul de Instagram al agenției, numai cu confirmarea agentului (`confirmed`).",
        input: z.object({
          id: z.uuid(),
          accountId: z.string().min(1).max(64),
          kind: z.enum(["ig_poster", "ig_album", "ig_photo", "ig_story"]),
          text: z.string().max(2200),
          files: z.array(z.string().min(1).max(300)).min(1).max(10),
          confirmed: z.boolean(),
        }),
        output: PromoPosted,
        handler: async ({ input, supabase, userId }) => (await import("@/lib/mobile-promotion.server")).mobileInstagramPost({ supabase, userId }, input),
      }),
    ),
  },
});
