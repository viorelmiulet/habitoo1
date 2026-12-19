import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { Deal, MOBILE_PAGE_SIZE, PropertySummary } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { searchTerm } from "@/lib/mobile-api";
import { coverPhotos, currentOrg, PROPERTY_COLUMNS, type PropertyRow, toPropertySummary } from "@/lib/mobile-api.server";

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
        output: z.object({ properties: z.array(PropertySummary), hasMore: z.boolean() }),
        handler: async ({ input, supabase }) => {
          const org = await currentOrg(supabase);
          if (!org) return { properties: [], hasMore: false };
          const offset = input.offset ?? 0;
          let query = supabase
            .from("properties")
            .select(PROPERTY_COLUMNS)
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
          const rows = ((data ?? []) as PropertyRow[]).slice(0, MOBILE_PAGE_SIZE);
          const covers = await coverPhotos(supabase, rows.map((row) => row.id));
          return {
            properties: rows.map((row) => toPropertySummary(row, covers.get(row.id) ?? null)),
            hasMore: (data ?? []).length > MOBILE_PAGE_SIZE,
          };
        },
      }),
    ),
  },
});
