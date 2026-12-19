import type { SupabaseClient } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import type { Database } from "@/integrations/supabase/types";
import { ContactDetail, ContactFields } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPatch, withoutUndefined } from "@/lib/api-route";
import { consentProblem } from "@/lib/mobile-api";
import {
  CONTACT_COLUMNS,
  type ContactRow,
  contactName,
  REQUEST_COLUMNS,
  type RequestRow,
  toContactDetail,
  toRequestSummary,
} from "@/lib/mobile-api.server";

type Db = SupabaseClient<Database>;

async function toDetail(supabase: Db, row: ContactRow) {
  const { data, error } = await supabase
    .from("requests")
    .select(REQUEST_COLUMNS)
    .eq("contact_id", row.id)
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) throw error;
  const mini = { id: row.id, name: contactName(row), phone: row.phone?.trim() || null };
  return toContactDetail(row, ((data ?? []) as RequestRow[]).map((request) => toRequestSummary(request, mini)));
}

async function readContact(supabase: Db, id: string): Promise<ContactRow> {
  const { data, error } = await supabase.from("contacts").select(CONTACT_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw apiError(404, "Contactul nu a fost găsit.");
  return data as ContactRow;
}

export const Route = createFileRoute("/api/public/mobile/contacts/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileContact",
        summary: "Fișa unui contact, cu acordul și cererile lui.",
        input: z.object({ id: z.uuid() }),
        output: ContactDetail,
        handler: async ({ input, supabase }) => toDetail(supabase, await readContact(supabase, input.id)),
      }),
      apiPatch({
        name: "updateMobileContact",
        summary: "Schimbă datele unui contact; acordul se trimite doar când se schimbă.",
        input: ContactFields.partial().extend({ id: z.uuid() }),
        output: ContactDetail,
        handler: async ({ input, supabase, userId }) => {
          const problem = consentProblem(input);
          if (problem) throw apiError(400, problem);
          const text = (value: string | undefined) => (value === undefined ? undefined : value || null);
          const patch = withoutUndefined({
            first_name: input.firstName,
            last_name: input.lastName,
            type: input.type,
            phone: text(input.phone),
            email: text(input.email),
            company: text(input.company),
            source: text(input.source),
            notes: text(input.notes),
            gdpr_consent: input.consent,
            gdpr_consent_method: input.consent === true ? input.consentMethod : undefined,
            updated_by: userId,
          });
          const { data, error } = await supabase.from("contacts").update(patch).eq("id", input.id).select(CONTACT_COLUMNS).maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(404, "Contactul nu a fost găsit.");
          return toDetail(supabase, data as ContactRow);
        },
      }),
    ),
  },
});
