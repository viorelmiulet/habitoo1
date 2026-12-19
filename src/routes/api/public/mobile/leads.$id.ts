import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { LeadDetail } from "@/lib/api-schemas/mobile";
import { apiDelete, apiError, apiGet, apiHandlers } from "@/lib/api-route";
import { LEAD_COLUMNS, type LeadRow, propertySummaries, toLeadSummary } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile/leads/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileLead",
        summary: "Fișa unui lead: notițe și proprietatea de care e legat.",
        input: z.object({ id: z.uuid() }),
        output: LeadDetail,
        handler: async ({ input, supabase }) => {
          const { data, error } = await supabase.from("leads").select(LEAD_COLUMNS).eq("id", input.id).is("deleted_at", null).maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(404, "Lead-ul nu a fost găsit.");
          const lead = data as LeadRow;
          const [{ data: notes, error: notesError }, properties] = await Promise.all([
            supabase
              .from("activities")
              .select("id,title,description,created_at")
              .eq("lead_id", input.id)
              .eq("kind", "note")
              .order("created_at", { ascending: false })
              .limit(50),
            propertySummaries(supabase, lead.property_id ? [lead.property_id] : []),
          ]);
          if (notesError) throw notesError;
          return {
            ...toLeadSummary(lead),
            notes: (notes ?? []).map((note) => ({
              id: note.id,
              text: note.description?.trim() || note.title,
              at: new Date(note.created_at).toISOString(),
            })),
            property: lead.property_id ? (properties.get(lead.property_id) ?? null) : null,
          };
        },
      }),
      apiDelete({
        name: "removeMobileLead",
        summary: "Șterge lead-ul după regulile CRM (ștergere recuperabilă de superadmin).",
        input: z.object({ id: z.uuid() }),
        output: z.object({ removed: z.boolean() }),
        handler: async ({ input, supabase }) => {
          const { error } = await supabase.rpc("delete_lead", { _id: input.id });
          if (error) throw error;
          return { removed: true };
        },
      }),
    ),
  },
});
