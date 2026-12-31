import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { HabiContext, HabiStart, HabiTurn } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";
import { HABI_MAX_CHARS, habiPage, habiSuggestions } from "@/lib/mobile-habi";

export const Route = createFileRoute("/api/public/mobile/habi")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileHabi",
        summary: "Habi – asistentul AI: dacă este pornit pentru agenție și sugestiile pentru ecranul din care a fost deschis.",
        input: HabiContext,
        output: HabiStart,
        handler: async ({ input, userId }) => {
          const { assistantUnavailableForUser } = await import("@/lib/ai/assistant/cores.server");
          const message = await assistantUnavailableForUser(userId);
          return { enabled: message === null, message, suggestions: message === null ? habiSuggestions(habiPage(input)) : [] };
        },
      }),
      apiPost({
        name: "sendMobileHabiMessage",
        summary: "Un mesaj către Habi, rutat ca pe site (conversație, agent CRM, plan sau text de marketing). O acțiune propusă se execută doar după aprobare.",
        input: HabiContext.extend({ message: z.string().trim().min(1).max(HABI_MAX_CHARS), conversationId: z.uuid().nullable().optional(), newConversationId: z.uuid().nullable().optional() }),
        output: HabiTurn,
        handler: async ({ input, supabase, userId, request }) => {
          await (await import("@/lib/ai-consent.server")).assertMobileAiConsent(request, supabase, userId);
          await assertMobileOrgActive(userId);
          const [{ runMobileHabiTurn }, { phoneLinkBase }] = await Promise.all([import("@/lib/mobile-habi.server"), import("@/lib/mobile-links")]);
          return runMobileHabiTurn(supabase, userId, { ...input, linkBase: phoneLinkBase(request) });
        },
      }),
    ),
  },
});
