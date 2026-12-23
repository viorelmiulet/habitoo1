import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { Deal, MOBILE_PAGE_SIZE, PropertyFields, PropertyListItem } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { floorLabel, ownLeadsFilter, searchTerm } from "@/lib/mobile-api";
import { propertyColumns, propertySaveProblem } from "@/lib/mobile-property";
import { assertMobileOrgActive, audit, coverPhotos, currentOrg, PROPERTY_COLUMNS, type PropertyRow, toPropertySummary } from "@/lib/mobile-api.server";
import { portalDisplayName, type PortalId } from "@/lib/portals/registry";

type Db = Parameters<typeof currentOrg>[0];
type ListRow = PropertyRow & { reference: string | null; floor: number | null; floor_label: string | null; building_floors: number | null };

/** Un răspuns e limitat la 1.000 de rânduri; o pagină de proprietăți încape de obicei într-o singură citire. */
const CHUNK = 1000;
const MAX_CHUNKS = 5;

/** Portalurile pe care e publicată fiecare proprietate din pagină, cu regula din fișă: bifat și sincronizat, portaluri diferite. O eroare dă 0. */
async function portalCounts(supabase: Db, ids: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (ids.length === 0) return counts;
  try {
    const names = new Map<string, Set<string>>();
    for (let chunk = 0; chunk < MAX_CHUNKS; chunk++) {
      const { data, error } = await supabase
        .from("portal_publications")
        .select("property_id,portal_key")
        .in("property_id", ids)
        .eq("enabled", true)
        .eq("status", "synced")
        .order("id", { ascending: true })
        .range(chunk * CHUNK, chunk * CHUNK + CHUNK - 1);
      if (error) return new Map();
      for (const row of data ?? []) {
        const set = names.get(row.property_id) ?? new Set<string>();
        set.add(portalDisplayName(row.portal_key as PortalId) || row.portal_key);
        names.set(row.property_id, set);
      }
      if ((data ?? []).length < CHUNK) break;
    }
    for (const [id, set] of names) counts.set(id, set.size);
    return counts;
  } catch {
    return new Map();
  }
}

/** Lead-urile „Nou” ale agentului pentru proprietățile din pagină, cu vizibilitatea listei de lead-uri. O eroare dă 0. */
async function newLeadCounts(supabase: Db, org: string, userId: string, ids: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (ids.length === 0) return counts;
  try {
    for (let chunk = 0; chunk < MAX_CHUNKS; chunk++) {
      const { data, error } = await supabase
        .from("leads")
        .select("property_id")
        .eq("organization_id", org)
        .is("deleted_at", null)
        .or(ownLeadsFilter(userId))
        .eq("stage", "new")
        .in("property_id", ids)
        .order("id", { ascending: true })
        .range(chunk * CHUNK, chunk * CHUNK + CHUNK - 1);
      if (error) return new Map();
      for (const row of data ?? []) if (row.property_id) counts.set(row.property_id, (counts.get(row.property_id) ?? 0) + 1);
      if ((data ?? []).length < CHUNK) break;
    }
    return counts;
  } catch {
    return new Map();
  }
}

export const Route = createFileRoute("/api/public/mobile/properties")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileProperties",
        summary: "Proprietățile pe care agentul le vede în CRM, cele mai recent modificate întâi.",
        input: z.object({
          q: z.string().max(100).optional(),
          deal: Deal.optional(),
          offset: z.number().int().min(0).max(100_000).optional(),
        }),
        output: z.object({ properties: z.array(PropertyListItem), hasMore: z.boolean() }),
        handler: async ({ input, supabase, userId }) => {
          const org = await currentOrg(supabase);
          if (!org) return { properties: [], hasMore: false };
          const offset = input.offset ?? 0;
          let query = supabase
            .from("properties")
            .select(`${PROPERTY_COLUMNS},reference,floor,floor_label,building_floors`)
            .eq("organization_id", org)
            .is("deleted_at", null)
            .neq("status", "archived");
          if (input.deal) query = query.eq("transaction_kind", input.deal);
          const term = searchTerm(input.q);
          if (term) {
            const like = `%${term}%`;
            query = query.or(
              `title.ilike.${like},address.ilike.${like},district.ilike.${like},city.ilike.${like},street.ilike.${like},reference.ilike.${like}`,
            );
          }
          const { data, error } = await query
            .order("updated_at", { ascending: false })
            .order("id", { ascending: false })
            .range(offset, offset + MOBILE_PAGE_SIZE);
          if (error) throw error;
          const rows = ((data ?? []) as unknown as ListRow[]).slice(0, MOBILE_PAGE_SIZE);
          const ids = rows.map((row) => row.id);
          const [covers, portals, leads] = await Promise.all([coverPhotos(supabase, ids), portalCounts(supabase, ids), newLeadCounts(supabase, org, userId, ids)]);
          return {
            properties: rows.map((row) => ({
              ...toPropertySummary(row, covers.get(row.id) ?? null),
              reference: row.reference?.trim() || null,
              floor: floorLabel(row.floor_label, row.floor, row.building_floors),
              portalCount: portals.get(row.id) ?? 0,
              newLeads: leads.get(row.id) ?? 0,
            })),
            hasMore: (data ?? []).length > MOBILE_PAGE_SIZE,
          };
        },
      }),
      apiPost({
        name: "createMobileProperty",
        summary: "Adaugă o proprietate ca ciornă, cu agentul care o adaugă drept responsabil.",
        input: PropertyFields,
        output: z.object({ id: z.uuid() }),
        handler: async ({ input, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const org = await currentOrg(supabase);
          if (!org) throw apiError(403, "Contul nu este asociat unei agenții.");
          const problem = propertySaveProblem(input);
          if (problem) throw apiError(400, problem);
          // Referință unică pe toată platforma, din aceeași secvență ca pe site.
          const { data: reference, error: referenceError } = await supabase.rpc("next_property_reference");
          if (referenceError) throw referenceError;
          const { data, error } = await supabase
            .from("properties")
            .insert({
              ...propertyColumns(input, null),
              organization_id: org,
              assigned_to: userId,
              created_by: userId,
              reference,
              status: "draft",
            } as never)
            .select("id")
            .single();
          if (error) throw error;
          await audit(supabase, { organizationId: org, actorId: userId, action: "property_created", entity: "property", entityId: data.id, newValues: { source: "mobile" } });
          return { id: data.id };
        },
      }),
    ),
  },
});
