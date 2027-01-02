import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { ActionNotice, OfferDraft, OfferKind, OfferPlan, OfferSend } from "@/lib/api-schemas/mobile-property-actions";
import { apiGet, apiHandlers, apiPost, apiPut } from "@/lib/api-route";

const actions = () => import("@/lib/mobile-property-actions.server");
const ID = z.object({ id: z.uuid() });

export const Route = createFileRoute("/api/public/mobile/properties/$id/offer")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePropertyOffer",
        summary: "Oferta pregătită pentru un client sau pentru un colaborator: motivul pentru care nu se poate trimite, mesajul, linkul și destinatarii găsiți.",
        input: z.object({ id: z.uuid(), kind: OfferKind, q: z.string().max(100).optional() }),
        output: OfferDraft,
        handler: async ({ input, supabase, userId }) => (await actions()).mobileOfferDraft({ supabase, userId }, input),
      }),
      apiPut({
        name: "prepareMobilePropertyOffer",
        summary: "Verifică trimiterea înainte ca telefonul să deschidă WhatsApp, SMS sau meniul de distribuire.",
        input: OfferSend,
        output: OfferPlan,
        handler: async ({ input, supabase, userId }) => (await actions()).mobileOfferPrepare({ supabase, userId }, input),
      }),
      apiPost({
        name: "sendMobilePropertyOffer",
        summary: "Înregistrează oferta trimisă; pe e-mail o trimite serverul, ca pe site.",
        input: OfferSend,
        output: ActionNotice,
        handler: async ({ input, supabase, userId }) => (await actions()).mobileOfferSend({ supabase, userId }, input),
      }),
    ),
  },
});
