import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { AiValue, AutofillProposal, AutofillSaved } from "@/lib/api-schemas/mobile";
import { apiError, apiHandlers, apiPatch, apiPost } from "@/lib/api-route";
import { AUTOFILL_MAX_PHOTOS } from "@/lib/ai/listing-autofill/schema";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";
import { autofillContextFromRow, autofillPatch, toMobileAutofill } from "@/lib/mobile-autofill";

export const Route = createFileRoute("/api/public/mobile/properties/$id/autofill")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "proposeMobileAutofill",
        summary: "„Anunț din poze și voce”: propune valori pentru câmpurile anunțului din pozele salvate și din ce a spus sau scris agentul, cu regulile de pe site. Nu salvează nimic.",
        input: z.object({ id: z.uuid(), text: z.string().max(4000), withPhotos: z.boolean() }),
        output: AutofillProposal,
        handler: async ({ input, supabase, userId, request }) => {
          await (await import("@/lib/ai-consent.server")).assertMobileAiConsent(request, supabase, userId);
          await assertMobileOrgActive(userId);
          const { data: row, error } = await supabase.from("properties").select("*").eq("id", input.id).is("deleted_at", null).maybeSingle();
          if (error) throw error;
          if (!row) throw apiError(404, "Proprietatea nu a fost găsită.");
          const { loadMobileListingPhotos } = await import("@/lib/mobile-ai.server");
          const images = input.withPhotos ? await loadMobileListingPhotos(supabase, input.id, AUTOFILL_MAX_PHOTOS) : [];
          const { autofillListingForUser } = await import("@/lib/ai/listing-autofill/for-user.server");
          const result = await autofillListingForUser(supabase, userId, { images, text: input.text, context: autofillContextFromRow(row as Record<string, unknown>) });
          if (!result.ok) throw apiError(400, result.message);
          return toMobileAutofill(result.proposal, row as Record<string, unknown>, images.length);
        },
      }),
      apiPatch({
        name: "saveMobileAutofill",
        summary: "Scrie în anunț valorile bifate de agent dintr-o propunere. Fiecare este verificată din nou după nomenclator; un câmp completat între timp rămâne neatins dacă nu a fost confirmat ca înlocuire.",
        input: z.object({ id: z.uuid(), values: z.record(z.string().max(60), AiValue), overrides: z.array(z.string().max(60)).max(80) }),
        output: AutofillSaved,
        handler: async ({ input, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const { data: row, error } = await supabase.from("properties").select("*").eq("id", input.id).is("deleted_at", null).maybeSingle();
          if (error) throw error;
          if (!row) throw apiError(404, "Proprietatea nu a fost găsită.");
          const { patch, refused } = autofillPatch(row as Record<string, unknown>, input.values, input.overrides);
          if (Object.keys(patch).length === 0) throw apiError(400, "Nicio valoare bifată nu a putut fi salvată. Cere din nou propunerile.");
          const { data: saved, error: failed } = await supabase
            .from("properties")
            .update({ ...patch, updated_by: userId })
            .eq("id", input.id)
            .is("deleted_at", null)
            .select("id")
            .maybeSingle();
          if (failed) throw failed;
          // Fără rând întors: agentul nu poate modifica proprietatea.
          if (!saved) throw apiError(403, "Nu poți modifica această proprietate.");
          return { saved: Object.keys(patch), refused };
        },
      }),
    ),
  },
});
