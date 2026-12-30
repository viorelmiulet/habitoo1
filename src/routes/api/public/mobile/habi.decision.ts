import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { HabiDecision } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile/habi/decision")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "decideMobileHabiAction",
        summary: "Aprobă sau respinge acțiunea propusă de Habi. Se execută exact acțiunea aprobată, o singură dată; la respingere nu se schimbă nimic.",
        input: z.object({ source: z.enum(["crm", "manager"]), runId: z.uuid(), approved: z.boolean() }),
        output: HabiDecision,
        handler: async ({ input, userId, supabase }) => {
          await assertMobileOrgActive(userId);
          const { decideMobileHabi } = await import("@/lib/mobile-habi.server");
          return decideMobileHabi(userId, input.source, input.runId, input.approved, supabase);
        },
      }),
    ),
  },
});
