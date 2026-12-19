import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { LeadNote } from "@/lib/api-schemas/mobile";
import { apiError, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/leads/$id/notes")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "addMobileLeadNote",
        summary: "Adaugă o notiță la un lead pe care agentul îl vede.",
        input: z.object({ id: z.uuid(), text: z.string().trim().min(1).max(2000) }),
        output: LeadNote,
        handler: async ({ input, supabase, userId }) => {
          const { data: lead, error: leadError } = await supabase
            .from("leads")
            .select("id,organization_id,property_id,contact_id")
            .eq("id", input.id)
            .is("deleted_at", null)
            .maybeSingle();
          if (leadError) throw leadError;
          if (!lead) throw apiError(404, "Lead-ul nu a fost găsit.");
          const now = new Date().toISOString();
          const { data, error } = await supabase
            .from("activities")
            .insert({
              organization_id: lead.organization_id,
              kind: "note",
              title: "Notiță",
              description: input.text,
              starts_at: now,
              status: "done",
              done: true,
              lead_id: lead.id,
              property_id: lead.property_id,
              contact_id: lead.contact_id,
              assigned_to: userId,
              created_by: userId,
            })
            .select("id,description,created_at")
            .single();
          if (error) throw error;
          await supabase.from("leads").update({ last_interaction_at: now }).eq("id", lead.id);
          return { id: data.id, text: data.description ?? input.text, at: new Date(data.created_at).toISOString() };
        },
      }),
    ),
  },
});
