import { createFileRoute } from "@tanstack/react-router";

import { FloorPlans, FloorPlanStartAsk, FloorPlanStarted } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/floor-plans")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileFloorPlans",
        summary: "Floor Planner: planurile 3D ale agenției, costul unei generări și creditele rămase.",
        output: FloorPlans,
        handler: async ({ supabase, userId }) => {
          const m = await import("@/lib/mobile-media.server");
          return m.mobileFloorPlans(supabase, userId);
        },
      }),
      apiPost({
        name: "startMobileFloorPlan",
        summary: "Generează planul 3D din schița încărcată, cu regulile și costul de pe site; aceeași cheie de cerere nu pornește și nu costă a doua oară.",
        input: FloorPlanStartAsk,
        output: FloorPlanStarted,
        handler: async ({ input, supabase, userId, request }) => {
          await (await import("@/lib/ai-consent.server")).assertMobileAiConsent(request, supabase, userId);
          const m = await import("@/lib/mobile-media.server");
          return m.mobileFloorPlanStart(supabase, userId, input);
        },
      }),
    ),
  },
});
