import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { PropertyForm } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers } from "@/lib/api-route";
import { propertyFormValues } from "@/lib/mobile-property";
import { computeCompleteness, completenessInputFromRow, missingRequiredMessage } from "@/lib/property-completeness";

export const Route = createFileRoute("/api/public/mobile/properties/$id/form")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePropertyForm",
        summary: "Valorile curente ale formularului unei proprietăți și ce mai lipsește pentru publicare.",
        input: z.object({ id: z.uuid() }),
        output: PropertyForm,
        handler: async ({ input, supabase }) => {
          const [{ data, error }, { count }] = await Promise.all([
            supabase.from("properties").select("*").eq("id", input.id).is("deleted_at", null).maybeSingle(),
            supabase.from("property_images").select("id", { count: "exact", head: true }).eq("property_id", input.id),
          ]);
          if (error) throw error;
          if (!data) throw apiError(404, "Proprietatea nu a fost găsită.");
          const row = data as unknown as Record<string, unknown>;
          const values = propertyFormValues(row);
          // IP5: un cont demonstrativ nu vede nota internă cu linkul anunțului de origine (nota rămâne în baza de date).
          if (values.internalNotes) {
            const [{ reviewDemoVisibleNote }, { isReviewDemoOrg }] = await Promise.all([import("@/lib/review-demo"), import("@/lib/review-demo.server")]);
            values.internalNotes = reviewDemoVisibleNote(await isReviewDemoOrg(data.organization_id), values.internalNotes);
          }
          const { data: owner } = values.ownerContactId
            ? await supabase.from("contacts").select("first_name,last_name").eq("id", values.ownerContactId).maybeSingle()
            : { data: null };
          const imageCount = count ?? 0;
          return {
            ...values,
            id: input.id,
            status: data.status,
            reference: data.reference,
            ownerName: owner ? `${owner.first_name} ${owner.last_name}`.trim() || "Proprietar" : null,
            missing: missingRequiredMessage(computeCompleteness(completenessInputFromRow(row, { imageCount, hasCover: imageCount > 0 }))),
          };
        },
      }),
    ),
  },
});
