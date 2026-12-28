import { createFileRoute } from "@tanstack/react-router";

import { MediaUpload } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/studio/upload")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "startMobileStudioUpload",
        summary: "Pregătește încărcarea fotografiei pentru Studio AI: întoarce adresa la care telefonul trimite fișierul.",
        output: MediaUpload,
        handler: async ({ supabase, userId }) => {
          const m = await import("@/lib/mobile-media.server");
          return m.mobileStudioUpload(supabase, userId);
        },
      }),
    ),
  },
});
