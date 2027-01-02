import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { PortalStats } from "@/lib/api-schemas/mobile-property-actions";
import { apiGet, apiHandlers } from "@/lib/api-route";

const actions = () => import("@/lib/mobile-property-actions.server");
const ID = z.object({ id: z.uuid() });

export const Route = createFileRoute("/api/public/mobile/properties/$id/portal-stats")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePropertyPortalStats",
        summary: "Vizualizări, contacte și favorite pe portaluri în ultimele 30 de zile.",
        input: ID,
        output: PortalStats,
        handler: async ({ input, supabase, userId }) => (await actions()).mobilePortalStats({ supabase, userId }, input.id),
      }),
    ),
  },
});
