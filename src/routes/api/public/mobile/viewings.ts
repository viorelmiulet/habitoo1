import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { Viewing } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { ownLeadsFilter } from "@/lib/mobile-api";
import { currentOrg, propertySummaries } from "@/lib/mobile-api.server";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_VIEWINGS = 100;

export const Route = createFileRoute("/api/public/mobile/viewings")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileViewings",
        summary: "Vizionările agentului din ziua cerută și din următoarele 7 zile.",
        input: z.object({ from: z.iso.datetime({ offset: true }) }),
        output: z.object({ viewings: z.array(Viewing) }),
        handler: async ({ input, supabase, userId }) => {
          const org = await currentOrg(supabase);
          if (!org) return { viewings: [] };
          const from = new Date(input.from);
          const to = new Date(from.getTime() + 8 * DAY_MS);
          const { data, error } = await supabase
            .from("activities")
            .select("id,title,starts_at,status,done,property_id,lead_id,contact_id")
            .eq("organization_id", org)
            .eq("kind", "viewing")
            .neq("status", "cancelled")
            .or(ownLeadsFilter(userId))
            .gte("starts_at", from.toISOString())
            .lt("starts_at", to.toISOString())
            .order("starts_at", { ascending: true })
            .order("id", { ascending: true })
            .limit(MAX_VIEWINGS);
          if (error) throw error;
          const rows = data ?? [];
          const ids = <T extends string | null>(values: T[]) => [...new Set(values.filter((value): value is NonNullable<T> => Boolean(value)))];
          const leadIds = ids(rows.map((row) => row.lead_id));
          const contactIds = ids(rows.map((row) => row.contact_id));
          const [properties, { data: leads }, { data: contacts }] = await Promise.all([
            propertySummaries(supabase, ids(rows.map((row) => row.property_id))),
            leadIds.length
              ? supabase.from("leads").select("id,name,phone").in("id", leadIds).is("deleted_at", null)
              : Promise.resolve({ data: [] as { id: string; name: string; phone: string | null }[] }),
            contactIds.length
              ? supabase.from("contacts").select("id,first_name,last_name,phone").in("id", contactIds)
              : Promise.resolve({ data: [] as { id: string; first_name: string; last_name: string; phone: string | null }[] }),
          ]);
          const leadById = new Map((leads ?? []).map((lead) => [lead.id, lead]));
          const contactById = new Map((contacts ?? []).map((contact) => [contact.id, contact]));
          return {
            viewings: rows.map((row) => {
              const lead = row.lead_id ? leadById.get(row.lead_id) : undefined;
              const contact = row.contact_id ? contactById.get(row.contact_id) : undefined;
              const person = lead
                ? { name: lead.name.trim() || "Fără nume", phone: lead.phone?.trim() || contact?.phone?.trim() || null, leadId: lead.id }
                : contact
                  ? { name: `${contact.first_name} ${contact.last_name}`.trim() || "Client", phone: contact.phone?.trim() || null, leadId: null }
                  : null;
              return {
                id: row.id,
                at: new Date(row.starts_at).toISOString(),
                title: row.title,
                done: row.done || row.status === "done",
                property: row.property_id ? (properties.get(row.property_id) ?? null) : null,
                person,
              };
            }),
          };
        },
      }),
    ),
  },
});
