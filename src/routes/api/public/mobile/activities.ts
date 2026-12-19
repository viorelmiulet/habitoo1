import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { Activity, ActivityFields, ActivityKind, ActivityStatus, MOBILE_PAGE_SIZE } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { activityEnd, ownLeadsFilter, searchTerm } from "@/lib/mobile-api";
import { ACTIVITY_COLUMNS, type ActivityRow, currentOrg, toActivities } from "@/lib/mobile-api.server";

const MAX_RANGE_ROWS = 300;

export const Route = createFileRoute("/api/public/mobile/activities")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileActivities",
        summary: "Activitățile pe care agentul le vede în CRM; cu `from` și `to` întoarce tot intervalul (calendar).",
        input: z.object({
          from: z.iso.datetime({ offset: true }).optional(),
          to: z.iso.datetime({ offset: true }).optional(),
          status: ActivityStatus.optional(),
          kind: ActivityKind.optional(),
          /** Doar ale agentului și cele neasignate; fără el, administratorul vede toată agenția. */
          mine: z.boolean().optional(),
          newestFirst: z.boolean().optional(),
          q: z.string().max(200).optional(),
          offset: z.number().int().min(0).max(100_000).optional(),
        }),
        output: z.object({ activities: z.array(Activity), hasMore: z.boolean() }),
        handler: async ({ input, supabase, userId }) => {
          const org = await currentOrg(supabase);
          if (!org) return { activities: [], hasMore: false };
          const offset = input.offset ?? 0;
          const size = input.from && input.to ? MAX_RANGE_ROWS : MOBILE_PAGE_SIZE;
          let query = supabase.from("activities").select(ACTIVITY_COLUMNS).eq("organization_id", org);
          if (input.from) query = query.gte("starts_at", input.from);
          if (input.to) query = query.lt("starts_at", input.to);
          if (input.status) query = query.eq("status", input.status);
          if (input.kind) query = query.eq("kind", input.kind);
          if (input.mine !== false) query = query.or(ownLeadsFilter(userId));
          const term = searchTerm(input.q);
          if (term) query = query.or(`title.ilike.%${term}%,description.ilike.%${term}%`);
          const ascending = input.newestFirst !== true;
          const { data, error } = await query.order("starts_at", { ascending }).order("id", { ascending }).range(offset, offset + size);
          if (error) throw error;
          const rows = (data ?? []) as ActivityRow[];
          return { activities: await toActivities(supabase, rows.slice(0, size)), hasMore: rows.length > size };
        },
      }),
      apiPost({
        name: "createMobileActivity",
        summary: "Adaugă o activitate (apel, întâlnire, vizionare, task…), implicit pentru agentul care o creează.",
        input: ActivityFields.partial().required({ kind: true, title: true, at: true }),
        output: Activity,
        handler: async ({ input, supabase, userId }) => {
          const org = await currentOrg(supabase);
          if (!org) throw apiError(403, "Agenția nu este configurată.");
          const duration = input.durationMinutes ?? 30;
          const status = input.status ?? "planned";
          const { data, error } = await supabase
            .from("activities")
            .insert({
              organization_id: org,
              created_by: userId,
              assigned_to: input.assignedTo === undefined ? userId : input.assignedTo,
              kind: input.kind,
              title: input.title,
              description: input.description || null,
              starts_at: input.at,
              ends_at: activityEnd(input.at, duration),
              duration_minutes: duration,
              status,
              done: status === "done",
              property_id: input.propertyId ?? null,
              lead_id: input.leadId ?? null,
              contact_id: input.contactId ?? null,
              request_id: input.requestId ?? null,
            })
            .select(ACTIVITY_COLUMNS)
            .single();
          if (error) throw error;
          const [activity] = await toActivities(supabase, [data as ActivityRow]);
          if (!activity) throw apiError(404, "Activitatea nu a fost găsită.");
          return activity;
        },
      }),
    ),
  },
});
