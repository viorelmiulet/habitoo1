import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { LeadStage, LeadSummary, ListLeadsInput, ListLeadsOutput, MOBILE_PAGE_SIZE } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { leadSearchFilter, ownLeadsFilter } from "@/lib/mobile-api";
import { audit, currentOrg, LEAD_COLUMNS, type LeadRow, toLeadSummary } from "@/lib/mobile-api.server";

const LEADS_PAGE = MOBILE_PAGE_SIZE * 2;
const offsetOf = (offset: number | undefined) => offset ?? 0;

type Db = Parameters<typeof currentOrg>[0];
type StageCounts = z.infer<typeof ListLeadsOutput>["stageCounts"];

/** Numărătorile pe etape, cu vizibilitatea listei, fără filtrul de etapă și fără căutare; le numără baza de date. O eroare dă `null`. */
async function leadStageCounts(supabase: Db, org: string, userId: string): Promise<StageCounts> {
  try {
    const counts = await Promise.all(
      LeadStage.options.map(async (stage) => {
        const { count, error } = await supabase
          .from("leads")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", org)
          .is("deleted_at", null)
          .or(ownLeadsFilter(userId))
          .eq("stage", stage);
        if (error) throw error;
        return [stage, count ?? 0] as const;
      }),
    );
    return Object.fromEntries(counts);
  } catch {
    return null;
  }
}

export const Route = createFileRoute("/api/public/mobile/leads")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileLeads",
        summary: "Lead-urile agentului (asignate lui sau neasignate), cele mai noi întâi, opțional dintr-o singură etapă și cu căutare după nume, telefon sau ce caută; prima pagină aduce și numărătorile pe etape.",
        input: ListLeadsInput,
        output: ListLeadsOutput,
        handler: async ({ input, supabase, userId }) => {
          const org = await currentOrg(supabase);
          if (!org) return { leads: [], hasMore: false, stageCounts: offsetOf(input.offset) === 0 ? {} : null };
          const offset = offsetOf(input.offset);
          let query = supabase.from("leads").select(LEAD_COLUMNS).eq("organization_id", org).is("deleted_at", null).or(ownLeadsFilter(userId));
          if (input.stage) query = query.eq("stage", input.stage);
          const search = leadSearchFilter(input.q);
          if (search) query = query.or(search);
          const [{ data, error }, stageCounts] = await Promise.all([
            query.order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + LEADS_PAGE),
            offset === 0 ? leadStageCounts(supabase, org, userId) : Promise.resolve(null),
          ]);
          if (error) throw error;
          const rows = (data ?? []) as unknown as LeadRow[];
          return { leads: rows.slice(0, LEADS_PAGE).map(toLeadSummary), hasMore: rows.length > LEADS_PAGE, stageCounts };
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
