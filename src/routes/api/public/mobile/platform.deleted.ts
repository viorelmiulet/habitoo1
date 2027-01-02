import { createFileRoute } from "@tanstack/react-router";

import { Deleted, DeletedAsk, DeletedRestore, DeletedRestoreAsk } from "@/lib/api-schemas/mobile-platform-control";
import { apiGet, apiPost, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/deleted")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobilePlatformDeleted",
        summary: "Anunțurile sau lead-urile șterse din toate agențiile, cu căutare, pe pagini, fiecare cu întrebarea restabilirii. Doar superadmin.",
        input: DeletedAsk,
        output: Deleted,
        handler: async ({ input, supabase }) => {
          const m = await import("@/lib/mobile-platform-control.server");
          return m.mobilePlatformDeleted(supabase, input);
        },
      }),
      apiPost({
        name: "restoreMobilePlatformDeleted",
        summary: "Restabilește un anunț sau un lead șters, cu aceleași funcții ale bazei de date ca pe site; anunțul nu se republică pe portaluri. Cere `confirmed`. Doar superadmin.",
        input: DeletedRestoreAsk,
        output: DeletedRestore,
        handler: async ({ input, supabase }) => {
          const m = await import("@/lib/mobile-platform-control.server");
          return m.mobilePlatformDeletedRestore(supabase, input);
        },
      }),
    ),
  },
});
