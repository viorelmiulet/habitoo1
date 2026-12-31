import { createFileRoute } from "@tanstack/react-router";

import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { keepRouteHandlersAlive } from "@/lib/after-response";

/**
 * IP2 — cererile de ștergere a contului făcute din aplicația de telefon: pornește ștergerea conturilor de agent
 * ajunse la termen și închide cererile al căror cont a fost șters, cu e-mailul de final. Nu atinge nicio altă cerere.
 */
export const Route = createFileRoute("/api/public/cron/account-deletion-requests")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const unauthorized = await authenticateCronRequest(request);
        if (unauthorized) return unauthorized;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { realSelfDeletionTickPorts, runSelfDeletionTick } = await import("@/lib/account-self-deletion.server");
        const result = await runSelfDeletionTick(realSelfDeletionTickPorts(supabaseAdmin));
        return Response.json({ ok: true, ...result });
      },
    },
  },
});

keepRouteHandlersAlive(Route);
