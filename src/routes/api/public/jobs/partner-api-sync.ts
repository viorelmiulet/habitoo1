import { keepRouteHandlersAlive } from "@/lib/after-response";
import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/partner-api-sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const body = (await request.json().catch(() => ({}))) as { mode?: string };
        const mode = body.mode === "full" ? "full" : "queue";
        const { runPartnerSync } = await import("@/lib/partner-api/sync.server");
        // Livrarea webhook-urilor rulează în cererea ei (trezită aici), cu timpul ei: nu mai așteaptă sincronizarea
        // și nu mai este tăiată odată cu ea.
        try {
          const { webhookStore } = await import("@/lib/partner-api/webhook.server");
          const woken = await webhookStore().then((store) => store.wake()).then(() => true, () => false);
          const sync = await runPartnerSync(mode);
          return Response.json({ success: true, ...sync, webhooks: { woken } });
        }
        catch { return Response.json({ success: false }, { status: 503 }); }
      },
    },
  },
});

// Lucrul continuă prin waitUntil chiar dacă apelantul închide conexiunea; răspunsul rămâne același.
keepRouteHandlersAlive(Route);
