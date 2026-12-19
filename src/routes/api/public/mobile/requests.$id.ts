import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { RequestDetail, RequestFields } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPatch, withoutUndefined } from "@/lib/api-route";
import { cleanList } from "@/lib/mobile-api";
import { contactMinis, REQUEST_COLUMNS, type RequestRow, toRequestDetail } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile/requests/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileRequest",
        summary: "Fișa unei cereri.",
        input: z.object({ id: z.uuid() }),
        output: RequestDetail,
        handler: async ({ input, supabase }) => {
          const { data, error } = await supabase.from("requests").select(REQUEST_COLUMNS).eq("id", input.id).maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(404, "Cererea nu a fost găsită.");
          const row = data as RequestRow;
          const contacts = await contactMinis(supabase, [row.contact_id]);
          return toRequestDetail(row, row.contact_id ? (contacts.get(row.contact_id) ?? null) : null);
        },
      }),
      apiPatch({
        name: "updateMobileRequest",
        summary: "Schimbă o cerere: criterii, stare sau prioritate.",
        input: RequestFields.partial().extend({ id: z.uuid() }),
        output: RequestDetail,
        handler: async ({ input, supabase, userId }) => {
          if (input.title !== undefined && !input.title) throw apiError(400, "Scrie un titlu pentru cerere.");
          const patch = withoutUndefined({
            title: input.title,
            kind: input.kind,
            contact_id: input.contactId,
            property_type: input.propertyType,
            budget_min: input.budgetMin,
            budget_max: input.budgetMax,
            currency: input.currency,
            cities: input.cities ? cleanList(input.cities) : undefined,
            areas: input.areas ? cleanList(input.areas) : undefined,
            rooms_min: input.roomsMin,
            rooms_max: input.roomsMax,
            surface_min: input.surfaceMin,
            furnished: input.furnished,
            wants_parking: input.wantsParking,
            wants_balcony: input.wantsBalcony,
            priority: input.priority,
            status: input.status,
            notes: input.notes === undefined ? undefined : input.notes || null,
            updated_by: userId,
          });
          const { data, error } = await supabase.from("requests").update(patch).eq("id", input.id).select(REQUEST_COLUMNS).maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(404, "Cererea nu a fost găsită.");
          const row = data as RequestRow;
          const contacts = await contactMinis(supabase, [row.contact_id]);
          return toRequestDetail(row, row.contact_id ? (contacts.get(row.contact_id) ?? null) : null);
        },
      }),
    ),
  },
});
