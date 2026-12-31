import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { CallEntity, CallNote } from "@/lib/api-schemas/mobile";
import { apiError, apiHandlers, apiPost } from "@/lib/api-route";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile/call-note")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "analyzeMobileCallNote",
        summary: "Analizează notița unui apel, scrisă sau dictată de agent: activitatea, pasul următor și propunerile de cerere, fiecare cu fragmentul din notiță. Nu salvează nimic.",
        input: CallEntity.extend({ text: z.string().trim().min(10).max(4000) }),
        output: CallNote,
        handler: async ({ input, supabase, userId, request }) => {
          await (await import("@/lib/ai-consent.server")).assertMobileAiConsent(request, supabase, userId);
          await assertMobileOrgActive(userId);
          const { analyzeCallNoteForUser } = await import("@/lib/ai/client-assist/call.server");
          const result = await analyzeCallNoteForUser(supabase, userId, { kind: input.kind, id: input.id }, input.text);
          if (!result.ok) throw apiError(400, result.message);
          return {
            activity: result.value.activity,
            followup: result.value.followup,
            changes: result.value.changes.flatMap((change) => (change.evidence?.trim() ? [{ field: change.field, text: change.text, evidence: change.evidence, value: change.value }] : [])),
          };
        },
      }),
    ),
  },
});
