import { createFileRoute } from "@tanstack/react-router";

import { DeletionAsk, DeletionPlan, DeletionStart, DeletionStartAsk } from "@/lib/api-schemas/mobile-platform-control";
import { apiGet, apiPost, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/deletions")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePlatformDeletion",
        summary: "Ce s-ar șterge odată cu un utilizator sau cu o agenție: datele asignate, anunțurile de retras de pe portaluri, cine le poate prelua și de ce ștergerea nu se poate porni. Doar citire. Doar superadmin.",
        input: DeletionAsk,
        output: DeletionPlan,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-platform-control.server");
          return m.mobilePlatformDeletion(supabase, userId, input);
        },
      }),
      apiPost({
        name: "startMobilePlatformDeletion",
        summary: "Pornește ștergerea definitivă a unui utilizator sau a unei agenții, cu realocarea ori ștergerea datelor, prin aceeași coadă ca pe site. Cere `confirmed`. Doar superadmin.",
        input: DeletionStartAsk,
        output: DeletionStart,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-platform-control.server");
          return m.mobilePlatformDeletionStart(supabase, userId, input);
        },
      }),
    ),
  },
});
