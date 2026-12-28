import { createFileRoute } from "@tanstack/react-router";

import { FloorPlanOne, MediaAsk, MediaDone } from "@/lib/api-schemas/mobile";
import { apiDelete, apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/floor-plans/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileFloorPlan",
        summary: "Starea unui plan 3D; unul întrerupt se închide ca eșuat și creditele se restituie, ca pe site.",
        input: MediaAsk,
        output: FloorPlanOne,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-media.server");
          return m.mobileFloorPlan(supabase, userId, input.id);
        },
      }),
      apiDelete({
        name: "deleteMobileFloorPlan",
        summary: "Șterge un plan 3D propriu, împreună cu schița și imaginea generată.",
        input: MediaAsk,
        output: MediaDone,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-media.server");
          return m.mobileFloorPlanDelete(supabase, userId, input.id);
        },
      }),
    ),
  },
});
