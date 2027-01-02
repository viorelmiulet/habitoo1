import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { PromoNetworkId, Promotion } from "@/lib/api-schemas/mobile-promotion";
import { apiGet, apiHandlers, apiPost, apiPut } from "@/lib/api-route";

const promo = () => import("@/lib/mobile-promotion.server");
const ID = z.object({ id: z.uuid() });

export const Route = createFileRoute("/api/public/mobile/properties/$id/promotion")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePropertyPromotion",
        summary: "Fila „Promovare”: textele pe rețele, fotografiile publicabile, paginile conectate, ultima postare și datele posterului.",
        input: ID,
        output: Promotion,
        handler: async ({ input, supabase, userId, request }) => (await promo()).mobilePromotion({ supabase, userId }, input.id, request),
      }),
      apiPost({
        name: "rewriteMobilePromotionText",
        summary: "„Generează alt text” pentru o rețea; întoarce doar propunerea.",
        input: z.object({ id: z.uuid(), network: PromoNetworkId }),
        output: z.object({ text: z.string() }),
        handler: async ({ input, supabase, userId, request }) => {
          await (await import("@/lib/ai-consent.server")).assertMobileAiConsent(request, supabase, userId);
          return (await promo()).mobilePromoRewrite({ supabase, userId }, input.id, input.network);
        },
      }),
      apiPut({
        name: "logMobilePromotionShare",
        summary: "Notează în jurnalul proprietății o distribuire făcută din telefon.",
        input: z.object({ id: z.uuid(), what: z.enum(["phone", "poster", "poster_shared"]) }),
        output: z.object({ done: z.boolean() }),
        handler: async ({ input, supabase, userId }) => (await promo()).mobilePromoShared({ supabase, userId }, input.id, input.what),
      }),
    ),
  },
});

