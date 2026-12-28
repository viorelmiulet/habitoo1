import { createFileRoute } from "@tanstack/react-router";

import { Clips, ClipsAsk } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/clips")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileClips",
        summary: "Clipurile mele: istoricul clipurilor generate de agent și muzica folosită, câte 24.",
        input: ClipsAsk,
        output: Clips,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-media.server");
          return m.mobileClips(supabase, userId, input);
        },
      }),
    ),
  },
});
