import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { LeadStage, LeadSummary } from "@/lib/api-schemas/mobile";
import { apiError, apiHandlers, apiPost } from "@/lib/api-route";
import { audit, LEAD_COLUMNS, type LeadRow, toLeadSummary } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile/leads/$id/stage")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "setMobileLeadStage",
        summary: "Mută lead-ul în altă etapă și scrie schimbarea în istoricul lui, ca în CRM.",
        input: z.object({ id: z.uuid(), stage: LeadStage, lostReason: z.string().trim().max(500).optional() }),
        output: LeadSummary,
        handler: async ({ input, supabase, userId }) => {
          const { data: before, error: readError } = await supabase
            .from("leads")
            .select("id,organization_id,stage")
            .eq("id", input.id)
            .is("deleted_at", null)
            .maybeSingle();
          if (readError) throw readError;
          if (!before) throw apiError(404, "Lead-ul nu a fost găsit.");
          if (input.stage === "lost" && !input.lostReason) throw apiError(400, "Scrie motivul pentru care lead-ul este pierdut.");
          const patch: { stage: typeof input.stage; last_interaction_at: string; lost_reason?: string | null } = {
            stage: input.stage,
            last_interaction_at: new Date().toISOString(),
          };
          if (input.stage === "lost") patch.lost_reason = input.lostReason ?? null;
          const { data, error } = await supabase.from("leads").update(patch).eq("id", input.id).select(LEAD_COLUMNS).maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(403, "Nu poți modifica acest lead.");
          if (before.stage !== input.stage) {
            const { error: eventError } = await supabase.from("lead_events").insert({
              organization_id: before.organization_id,
              lead_id: input.id,
              from_stage: before.stage,
              to_stage: input.stage,
              actor_id: userId,
              note: input.lostReason ?? null,
            });
            if (eventError) throw eventError;
            await audit(supabase, {
              organizationId: before.organization_id,
              actorId: userId,
              action: "lead.stage_change",
              entity: "lead",
              entityId: input.id,
              oldValues: { stage: before.stage },
              newValues: { stage: input.stage },
            });
          }
          return toLeadSummary(data as LeadRow);
        },
      }),
    ),
  },
});
