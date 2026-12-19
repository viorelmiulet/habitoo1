import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { ContactDetail, ContactFields, ContactSummary, MOBILE_PAGE_SIZE } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { consentProblem, searchTerm } from "@/lib/mobile-api";
import { CONTACT_COLUMNS, type ContactRow, currentOrg, toContactDetail, toContactSummary } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile/contacts")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileContacts",
        summary: "Contactele agenției, cele mai noi întâi, cu căutare după nume, telefon, email sau companie.",
        input: z.object({ q: z.string().max(200).optional(), offset: z.number().int().min(0).max(100_000).optional() }),
        output: z.object({ contacts: z.array(ContactSummary), hasMore: z.boolean() }),
        handler: async ({ input, supabase }) => {
          const org = await currentOrg(supabase);
          if (!org) return { contacts: [], hasMore: false };
          const offset = input.offset ?? 0;
          let query = supabase.from("contacts").select(CONTACT_COLUMNS).eq("organization_id", org);
          const term = searchTerm(input.q);
          if (term) {
            query = query.or(
              `first_name.ilike.%${term}%,last_name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%,company.ilike.%${term}%`,
            );
          }
          const { data, error } = await query
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .range(offset, offset + MOBILE_PAGE_SIZE);
          if (error) throw error;
          const rows = (data ?? []) as ContactRow[];
          return { contacts: rows.slice(0, MOBILE_PAGE_SIZE).map(toContactSummary), hasMore: rows.length > MOBILE_PAGE_SIZE };
        },
      }),
      apiPost({
        name: "createMobileContact",
        summary: "Adaugă un contact asignat agentului care îl creează.",
        input: ContactFields.partial().required({ firstName: true }),
        output: ContactDetail,
        handler: async ({ input, supabase, userId }) => {
          const org = await currentOrg(supabase);
          if (!org) throw apiError(403, "Agenția nu este configurată.");
          if (!input.firstName && !input.lastName && !input.company) throw apiError(400, "Scrie numele contactului.");
          const problem = consentProblem(input);
          if (problem) throw apiError(400, problem);
          const { data, error } = await supabase
            .from("contacts")
            .insert({
              organization_id: org,
              assigned_to: userId,
              created_by: userId,
              first_name: input.firstName,
              last_name: input.lastName ?? "",
              type: input.type ?? "buyer",
              phone: input.phone || null,
              email: input.email || null,
              company: input.company || null,
              source: input.source || null,
              notes: input.notes || null,
              gdpr_consent: input.consent === true,
              gdpr_consent_method: input.consent === true ? (input.consentMethod ?? null) : null,
            })
            .select(CONTACT_COLUMNS)
            .single();
          if (error) throw error;
          return toContactDetail(data as ContactRow, []);
        },
      }),
    ),
  },
});
