import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { MOBILE_PAGE_SIZE, RequestDetail, RequestFields, RequestSummary } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { cleanList, requestTitle, searchTerm } from "@/lib/mobile-api";
import { contactMinis, currentOrg, REQUEST_COLUMNS, type RequestRow, toRequestDetail, toRequestSummary } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile/requests")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileRequests",
        summary: "Cererile pe care agentul le vede în CRM, cele mai noi întâi.",
        input: z.object({ q: z.string().max(200).optional(), offset: z.number().int().min(0).max(100_000).optional() }),
        output: z.object({ requests: z.array(RequestSummary), hasMore: z.boolean() }),
        handler: async ({ input, supabase }) => {
          const org = await currentOrg(supabase);
          if (!org) return { requests: [], hasMore: false };
          const offset = input.offset ?? 0;
          let query = supabase.from("requests").select(REQUEST_COLUMNS).eq("organization_id", org);
          const term = searchTerm(input.q);
          if (term) query = query.ilike("title", `%${term}%`);
          const { data, error } = await query
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .range(offset, offset + MOBILE_PAGE_SIZE);
          if (error) throw error;
          const rows = (data ?? []) as RequestRow[];
          const contacts = await contactMinis(supabase, rows.map((row) => row.contact_id));
          return {
            requests: rows.slice(0, MOBILE_PAGE_SIZE).map((row) => toRequestSummary(row, row.contact_id ? (contacts.get(row.contact_id) ?? null) : null)),
            hasMore: rows.length > MOBILE_PAGE_SIZE,
          };
        },
      }),
      apiPost({
        name: "createMobileRequest",
        summary: "Adaugă o cerere asignată agentului care o creează.",
        input: RequestFields.partial().required({ kind: true }),
        output: RequestDetail,
        handler: async ({ input, supabase, userId }) => {
          const org = await currentOrg(supabase);
          if (!org) throw apiError(403, "Agenția nu este configurată.");
          const cities = cleanList(input.cities);
          const areas = cleanList(input.areas);
          const { data, error } = await supabase
            .from("requests")
            .insert({
              organization_id: org,
              assigned_to: userId,
              created_by: userId,
              title: requestTitle({ ...input, cities, areas }),
              kind: input.kind,
              contact_id: input.contactId ?? null,
              property_type: input.propertyType ?? null,
              budget_min: input.budgetMin ?? null,
              budget_max: input.budgetMax ?? null,
              currency: input.currency ?? "EUR",
              cities,
              areas,
              rooms_min: input.roomsMin ?? null,
              rooms_max: input.roomsMax ?? null,
              surface_min: input.surfaceMin ?? null,
              furnished: input.furnished ?? false,
              wants_parking: input.wantsParking ?? false,
              wants_balcony: input.wantsBalcony ?? false,
              priority: input.priority ?? "medium",
              status: input.status ?? "new",
              notes: input.notes || null,
              source: "Aplicația de telefon",
            })
            .select(REQUEST_COLUMNS)
            .single();
          if (error) throw error;
          const row = data as RequestRow;
          const contacts = await contactMinis(supabase, [row.contact_id]);
          return toRequestDetail(row, row.contact_id ? (contacts.get(row.contact_id) ?? null) : null);
        },
      }),
    ),
  },
});
