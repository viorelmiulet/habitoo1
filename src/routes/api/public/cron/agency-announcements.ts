/**
 * NL1 — lucrătorul comunicărilor SuperAdmin către agenții. Apel programat administrat;
 * fără comunicări în trimitere sau scadente, iese după o singură interogare.
 * Pornirea, luarea destinatarilor și încheierea sunt în funcțiile `agency_announcement_*`.
 */
import { keepRouteHandlersAlive } from "@/lib/after-response";
import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/cron/agency-announcements")({
  server: { handlers: { POST: async ({ request }) => {
    const authFailure = await authenticateCronRequest(request);
    if (authFailure) return authFailure;
    const { runAnnouncements } = await import("@/lib/announcements/worker.server");
    try {
      return Response.json({ ok: true, ...(await runAnnouncements()) });
    } catch (e) {
      console.error("[announcements] worker failed", (e as Error).message);
      return Response.json({ ok: false }, { status: 500 });
    }
  } } },
});

// Lucrul continuă prin waitUntil chiar dacă apelantul închide conexiunea; răspunsul rămâne același.
keepRouteHandlersAlive(Route);
