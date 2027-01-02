import { createFileRoute } from "@tanstack/react-router";

import { Audit, AuditAsk } from "@/lib/api-schemas/mobile-platform-control";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/platform/audit")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobilePlatformAudit",
        summary: "Jurnalul de audit al platformei: cine a făcut ce și când, cu căutare după acțiune sau entitate, perioadă și agenție, pe pagini. Doar superadmin.",
        input: AuditAsk,
        output: Audit,
        handler: async ({ input, supabase }) => {
          const m = await import("@/lib/mobile-platform-control.server");
          return m.mobilePlatformAudit(supabase, input);
        },
      }),
    ),
  },
});
