import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPost } from "@/lib/api-route";
import { audit } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile/viewings/$id")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "setMobileViewingDone",
        summary: "Bifează sau redeschide o vizionare pe care agentul o vede.",
        input: z.object({ id: z.uuid(), done: z.boolean() }),
        output: z.object({ id: z.uuid(), done: z.boolean() }),
        handler: async ({ input, supabase, userId }) => {
          const { data: before, error: readError } = await supabase
            .from("activities")
            .select("id,organization_id,kind")
            .eq("id", input.id)
            .maybeSingle();
          if (readError) throw readError;
          if (!before || before.kind !== "viewing") throw apiError(404, "Vizionarea nu a fost găsită.");
          const status = input.done ? ("done" as const) : ("planned" as const);
          const { error } = await supabase.from("activities").update({ status, done: input.done }).eq("id", input.id);
          if (error) throw error;
          await audit(supabase, {
            organizationId: before.organization_id,
            actorId: userId,
            action: "activity.status",
            entity: "activity",
            entityId: input.id,
            newValues: { status },
          });
          return { id: input.id, done: input.done };
        },
      }),
    ),
  },
});
