import { createFileRoute } from "@tanstack/react-router";

import { DeletionJob, DeletionJobAsk } from "@/lib/api-schemas/mobile-platform-control";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/deletions/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePlatformDeletionJob",
        summary: "Mersul unei ștergeri pornite: câte proprietăți au fost lucrate, câte anunțuri au fost retrase, erorile și retragerile de făcut manual. Doar superadmin.",
        input: DeletionJobAsk,
        output: DeletionJob,
        handler: async ({ input, supabase }) => {
          const m = await import("@/lib/mobile-platform-control.server");
          return m.mobilePlatformDeletionJob(supabase, input);
        },
      }),
    ),
  },
});
