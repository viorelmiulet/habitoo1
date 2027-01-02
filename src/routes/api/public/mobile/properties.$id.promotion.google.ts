import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { PromoGoogle, PromoGoogleDone } from "@/lib/api-schemas/mobile-promotion";
import { apiDelete, apiGet, apiHandlers, apiPost } from "@/lib/api-route";

const promo = () => import("@/lib/mobile-promotion.server");

export const Route = createFileRoute("/api/public/mobile/properties/$id/promotion/google")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePropertyGooglePost",
        summary: "Cardul „Google” al proprietății; `google: null` când funcția este oprită pentru agenție.",
        input: z.object({ id: z.uuid() }),
        output: PromoGoogle,
        handler: async ({ input, supabase, userId }) => (await promo()).mobileGooglePost({ supabase, userId }, input.id),
      }),
      apiPost({
        name: "postMobilePropertyToGoogle",
        summary: "Publică sau modifică postarea de pe profilul Google al agenției, numai cu confirmarea agentului (`confirmed`).",
        input: z.object({ id: z.uuid(), text: z.string().max(6000), cta: z.enum(["learn_more", "call"]), imageId: z.uuid(), edit: z.boolean(), confirmed: z.boolean() }),
        output: PromoGoogleDone,
        handler: async ({ input, supabase, userId }) => (await promo()).mobileGooglePublish({ supabase, userId }, input),
      }),
      apiDelete({
        name: "deleteMobilePropertyGooglePost",
        summary: "Șterge postarea de pe Google, numai cu confirmarea agentului (`confirmed`).",
        input: z.object({ id: z.uuid(), confirmed: z.boolean() }),
        output: PromoGoogleDone,
        handler: async ({ input, supabase, userId }) => (await promo()).mobileGoogleDelete({ supabase, userId }, input),
      }),
    ),
  },
});
