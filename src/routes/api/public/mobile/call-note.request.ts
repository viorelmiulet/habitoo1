import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { AiValue, CallEntity } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile/call-note/request")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileCallRequests",
        summary: "Cererile contactului sau ale lead-ului pe care agentul le poate completa dintr-o notiță de apel.",
        input: CallEntity,
        output: z.object({ requests: z.array(z.object({ id: z.uuid(), title: z.string() })) }),
        handler: async ({ input, supabase, userId }) => {
          const { callRequestsForUser } = await import("@/lib/ai/client-assist/call.server");
          try {
            const rows = await callRequestsForUser(supabase, userId, input);
            return { requests: rows.map((row) => ({ id: row.id, title: row.title ?? "Cerere" })) };
          } catch {
            throw apiError(400, "Cererile nu au putut fi încărcate.");
          }
        },
      }),
      apiPost({
        name: "confirmMobileCallRequest",
        summary: "Salvează în cerere doar propunerile bifate de agent, fiecare reverificată pe textul notiței. Fără bife nu se scrie nimic.",
        input: CallEntity.extend({
          requestId: z.uuid().nullable(),
          text: z.string().trim().min(1).max(12_000),
          values: z.record(z.string().max(40), AiValue),
          fields: z.array(z.string().max(40)).min(1).max(20),
        }),
        output: z.object({ id: z.uuid() }),
        handler: async ({ input, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const { confirmCallRequestForUser } = await import("@/lib/ai/client-assist/call.server");
          const result = await confirmCallRequestForUser(supabase, userId, { entity: { kind: input.kind, id: input.id }, requestId: input.requestId, source: input.text, request: input.values, fields: input.fields });
          if (!result.ok) throw apiError(400, result.message);
          return { id: result.value };
        },
      }),
    ),
  },
});
