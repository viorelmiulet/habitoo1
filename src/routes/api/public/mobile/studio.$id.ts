import { createFileRoute } from "@tanstack/react-router";

import { MediaAsk, MediaDone, StudioOne } from "@/lib/api-schemas/mobile";
import { apiDelete, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/studio/$id")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "refreshMobileStudioItem",
        summary: "Starea unei generări Studio AI; cât rulează un video, întreabă furnizorul și salvează rezultatul, ca pe site.",
        input: MediaAsk,
        output: StudioOne,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-media.server");
          return m.mobileStudioRefresh(supabase, userId, input.id);
        },
      }),
      apiDelete({
        name: "deleteMobileStudioItem",
        summary: "Șterge un rezultat Studio AI propriu, împreună cu fișierele lui.",
        input: MediaAsk,
        output: MediaDone,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-media.server");
          return m.mobileStudioDelete(supabase, userId, input.id);
        },
      }),
    ),
  },
});
