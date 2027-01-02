import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { PropertyActions } from "@/lib/api-schemas/mobile-property-actions";
import { apiGet, apiHandlers } from "@/lib/api-route";

const actions = () => import("@/lib/mobile-property-actions.server");
const ID = z.object({ id: z.uuid() });

export const Route = createFileRoute("/api/public/mobile/properties/$id/actions")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePropertyActions",
        summary: "Ce acțiuni are cel conectat în fișa proprietății, cu regulile site-ului.",
        input: ID,
        output: PropertyActions,
        handler: async ({ input, supabase, userId }) => (await actions()).mobilePropertyActions({ supabase, userId }, input.id),
      }),
    ),
  },
});
