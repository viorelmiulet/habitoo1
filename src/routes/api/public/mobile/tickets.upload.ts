import { createFileRoute } from "@tanstack/react-router";

import { TicketImageAsk, TicketImageStart } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/tickets/upload")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "startMobileTicketImage",
        summary: "Pregătește încărcarea unei imagini pentru un mesaj încă netrimis al unui tichet: întoarce adresa la care telefonul trimite fișierul JPEG.",
        input: TicketImageAsk,
        output: TicketImageStart,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-admin.server");
          return m.mobileTicketImageStart(supabase, userId, input);
        },
      }),
    ),
  },
});
