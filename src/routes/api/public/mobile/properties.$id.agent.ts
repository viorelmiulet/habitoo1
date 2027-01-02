import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { PropertyAgents, ReassignResult } from "@/lib/api-schemas/mobile-property-actions";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

const actions = () => import("@/lib/mobile-property-actions.server");
const ID = z.object({ id: z.uuid() });

export const Route = createFileRoute("/api/public/mobile/properties/$id/agent")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePropertyAgents",
        summary: "Agentul responsabil și colegii activi către care poate fi mutat anunțul; doar pentru administrator.",
        input: ID,
        output: PropertyAgents,
        handler: async ({ input, supabase, userId }) => (await actions()).mobilePropertyAgents({ supabase, userId }, input.id),
      }),
      apiPost({
        name: "reassignMobileProperty",
        summary: "Schimbă agentul responsabil, cu regulile site-ului.",
        input: z.object({ id: z.uuid(), agentId: z.uuid() }),
        output: ReassignResult,
        handler: async ({ input, supabase, userId }) => (await actions()).mobileReassignProperty({ supabase, userId }, input.id, input.agentId),
      }),
    ),
  },
});
