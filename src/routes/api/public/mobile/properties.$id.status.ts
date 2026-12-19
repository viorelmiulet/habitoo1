import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { PropertyStatus, PropertyStatusChoice } from "@/lib/api-schemas/mobile";
import { apiError, apiHandlers, apiPost } from "@/lib/api-route";
import { assertMobileOrgActive, userMessage } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile/properties/$id/status")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "setMobilePropertyStatus",
        summary: "Schimbă statusul unei proprietăți; „Vândut” și „Închiriat” pun retragerile de pe portaluri în coadă.",
        input: z.object({ id: z.uuid(), status: PropertyStatusChoice }),
        output: z.object({ status: PropertyStatus, withdrawals: z.number() }),
        handler: async ({ input, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const { data: before, error } = await supabase.from("properties").select("id").eq("id", input.id).is("deleted_at", null).maybeSingle();
          if (error) throw error;
          if (!before) throw apiError(404, "Proprietatea nu a fost găsită.");
          // Dreptul de modificare se verifică înainte: fără el nu se schimbă nimic și nu pleacă nicio retragere.
          const { data: allowed, error: accessError } = await supabase.from("properties").update({ updated_by: userId } as never).eq("id", input.id).select("id");
          if (accessError) throw accessError;
          if (!allowed || allowed.length === 0) throw apiError(403, "Nu poți modifica această proprietate.");
          const { changePropertyStatusCore } = await import("@/lib/property-status.server");
          let queued = 0;
          try {
            // Aceeași cale ca pe site: ciorna devine „Activ” doar completă, iar retragerile rulează în fundal.
            const out = await changePropertyStatusCore({ userId, supabase: supabase as never }, { propertyIds: [input.id], status: input.status });
            queued = out.queued + out.manual;
          } catch (problem) {
            throw apiError(400, userMessage(problem, "Statusul nu a putut fi schimbat."));
          }
          const { data: after } = await supabase.from("properties").select("status").eq("id", input.id).maybeSingle();
          // RLS: dacă statusul nu s-a schimbat, agentul nu are voie să modifice anunțul.
          if (!after || after.status !== input.status) throw apiError(403, "Nu poți modifica această proprietate.");
          return { status: after.status, withdrawals: queued };
        },
      }),
    ),
  },
});
