import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { LeadSummary, MOBILE_PAGE_SIZE } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { ownLeadsFilter } from "@/lib/mobile-api";
import { audit, currentOrg, LEAD_COLUMNS, type LeadRow, toLeadSummary } from "@/lib/mobile-api.server";

const LEADS_PAGE = MOBILE_PAGE_SIZE * 2;

export const Route = createFileRoute("/api/public/mobile/leads")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileLeads",
        summary: "Lead-urile agentului (asignate lui sau neasignate), cele mai noi întâi.",
        input: z.object({ offset: z.number().int().min(0).max(100_000).optional() }),
        output: z.object({ leads: z.array(LeadSummary), hasMore: z.boolean() }),
        handler: async ({ input, supabase, userId }) => {
          const org = await currentOrg(supabase);
          if (!org) return { leads: [], hasMore: false };
          const offset = input.offset ?? 0;
          const { data, error } = await supabase
            .from("leads")
            .select(LEAD_COLUMNS)
            .eq("organization_id", org)
            .is("deleted_at", null)
            .or(ownLeadsFilter(userId))
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .range(offset, offset + LEADS_PAGE);
          if (error) throw error;
          const rows = (data ?? []) as LeadRow[];
          return { leads: rows.slice(0, LEADS_PAGE).map(toLeadSummary), hasMore: rows.length > LEADS_PAGE };
        },
      }),
      apiPost({
        name: "createMobileLead",
        summary: "Adaugă un lead asignat agentului care îl creează.",
        input: z.object({
          name: z.string().trim().min(1).max(200),
          phone: z.string().trim().max(40).optional(),
          wants: z.string().trim().max(2000).optional(),
        }),
        output: LeadSummary,
        handler: async ({ input, supabase, userId }) => {
          const org = await currentOrg(supabase);
          if (!org) throw apiError(403, "Agenția nu este configurată.");
          const payload = {
            organization_id: org,
            assigned_to: userId,
            created_by: userId,
            name: input.name,
            phone: input.phone || null,
            notes: input.wants || null,
            source: "Aplicația de telefon",
            stage: "new" as const,
            last_interaction_at: new Date().toISOString(),
          };
          const { data, error } = await supabase.from("leads").insert(payload).select(LEAD_COLUMNS).single();
          if (error) throw error;
          await audit(supabase, { organizationId: org, actorId: userId, action: "lead.create", entity: "lead", entityId: data.id, newValues: payload });
          return toLeadSummary(data as LeadRow);
        },
      }),
    ),
  },
});
