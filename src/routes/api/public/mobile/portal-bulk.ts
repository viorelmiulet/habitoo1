import { createFileRoute } from "@tanstack/react-router";

import { BulkActivity, BulkActivityInput, BulkStart, BulkStartInput } from "@/lib/api-schemas/mobile-portal-hub";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/portal-bulk")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePortalBulkActivity",
        summary: "Progresul publicărilor și retragerilor în grup pornite de utilizator și, pentru loturile date, rezultatul pe fiecare anunț.",
        input: BulkActivityInput,
        output: BulkActivity,
        handler: async ({ input, supabase, userId }) => (await import("@/lib/mobile-portal-hub.server")).mobileBulkActivity({ supabase, userId }, input),
      }),
      apiPost({
        name: "startMobilePortalBulk",
        summary: "Pornește publicarea sau retragerea în grup prin coada site-ului, după confirmarea numerelor citite de server.",
        input: BulkStartInput,
        output: BulkStart,
        handler: async ({ input, supabase, userId }) => (await import("@/lib/mobile-portal-hub.server")).mobileBulkStart({ supabase, userId }, input),
      }),
    ),
  },
});
