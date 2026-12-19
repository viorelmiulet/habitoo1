import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { Activity, ActivityFields } from "@/lib/api-schemas/mobile";
import { apiDelete, apiError, apiHandlers, apiPatch } from "@/lib/api-route";
import { activityEnd } from "@/lib/mobile-api";
import { ACTIVITY_COLUMNS, type ActivityRow, audit, toActivities } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile/activities/$id")({
  server: {
    handlers: apiHandlers(
      apiPatch({
        name: "updateMobileActivity",
        summary: "Schimbă o activitate: doar câmpurile trimise (stare, reprogramare, titlu…).",
        input: ActivityFields.partial().extend({ id: z.uuid() }),
        output: Activity,
        handler: async ({ input, supabase, userId }) => {
          const { data: before, error: readError } = await supabase.from("activities").select(ACTIVITY_COLUMNS).eq("id", input.id).maybeSingle();
          if (readError) throw readError;
          if (!before) throw apiError(404, "Activitatea nu a fost găsită.");
          const row = before as ActivityRow;
          const patch: Record<string, unknown> = {};
          if (input.kind !== undefined) patch["kind"] = input.kind;
          if (input.title !== undefined) patch["title"] = input.title;
          if (input.description !== undefined) patch["description"] = input.description || null;
          if (input.assignedTo !== undefined) patch["assigned_to"] = input.assignedTo;
          if (input.propertyId !== undefined) patch["property_id"] = input.propertyId;
          if (input.leadId !== undefined) patch["lead_id"] = input.leadId;
          if (input.contactId !== undefined) patch["contact_id"] = input.contactId;
          if (input.requestId !== undefined) patch["request_id"] = input.requestId;
          if (input.at !== undefined || input.durationMinutes !== undefined) {
            const startsAt = input.at ?? new Date(row.starts_at).toISOString();
            const duration = input.durationMinutes ?? (row.duration_minutes || 30);
            patch["starts_at"] = startsAt;
            patch["ends_at"] = activityEnd(startsAt, duration);
            if (input.durationMinutes !== undefined) patch["duration_minutes"] = duration;
          }
          if (input.status !== undefined) {
            patch["status"] = input.status;
            patch["done"] = input.status === "done";
          }
          if (Object.keys(patch).length === 0) {
            const [same] = await toActivities(supabase, [row]);
            if (!same) throw apiError(404, "Activitatea nu a fost găsită.");
            return same;
          }
          const { data, error } = await supabase.from("activities").update(patch as never).eq("id", input.id).select(ACTIVITY_COLUMNS).maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(404, "Activitatea nu a fost găsită.");
          if (input.status !== undefined && input.status !== row.status) {
            await audit(supabase, { organizationId: row.organization_id, actorId: userId, action: "activity.status", entity: "activity", entityId: input.id, newValues: { status: input.status } });
          }
          const [activity] = await toActivities(supabase, [data as ActivityRow]);
          if (!activity) throw apiError(404, "Activitatea nu a fost găsită.");
          return activity;
        },
      }),
      apiDelete({
        name: "removeMobileActivity",
        summary: "Șterge o activitate pe care agentul o vede.",
        input: z.object({ id: z.uuid() }),
        output: z.object({ id: z.uuid() }),
        handler: async ({ input, supabase }) => {
          const { data, error } = await supabase.from("activities").delete().eq("id", input.id).select("id");
          if (error) throw error;
          if (!data || data.length === 0) throw apiError(404, "Activitatea nu a fost găsită.");
          return { id: input.id };
        },
      }),
    ),
  },
});
