import { createFileRoute } from "@tanstack/react-router";

import { MediaUpload } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/floor-plans/upload")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "startMobileFloorPlanUpload",
        summary: "Pregătește încărcarea schiței pentru Floor Planner: întoarce adresa la care telefonul trimite fișierul.",
        output: MediaUpload,
        handler: async ({ supabase, userId }) => {
          const m = await import("@/lib/mobile-media.server");
          return m.mobileFloorPlanUpload(supabase, userId);
        },
      }),
    ),
  },
});
