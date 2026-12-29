// Verificarea abonamentelor (la 10 minute): oprirea accesului la expirare și notificările din aplicație se fac
// în baza de date (`subscription_enforce_daily`), iar această rută trimite singurul email de la expirare.
// Nu mai există zile de folosire după expirare și nici emailul care le anunța (AB4).
// Apelantul este autentificat cu secretul de cron generat de platformă.
import { keepRouteHandlersAlive } from "@/lib/after-response";
import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import type { ExpiredOrg } from "@/lib/subscription-expiry.server";

/** Revendică agențiile al căror termen a expirat și trimite emailul administratorilor lor, o singură dată. */
async function sendPendingExpiredEmails() {
  const apiKey = process.env["LOVABLE_API_KEY"];
  // Fără cheia de trimitere nu se revendică nimic: emailul pleacă la o rulare următoare.
  if (!apiKey) return { emailsSent: 0 };

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("subscription_expired_email_claim");
  if (error) throw new Error(error.message);
  const orgs = (Array.isArray(data) ? data : []) as unknown as ExpiredOrg[];
  if (orgs.length === 0) return { emailsSent: 0 };

  const [{ sendLovableEmail }, { sendExpiredEmails }] = await Promise.all([
    import("@lovable.dev/email-js"),
    import("@/lib/subscription-expiry.server"),
  ]);
  return sendExpiredEmails(orgs, {
    admins: async (organizationId) => {
      const { data: roles } = await supabaseAdmin
        .from("user_roles")
        .select("user_id")
        .eq("organization_id", organizationId)
        .eq("role", "agency_admin");
      const ids = Array.from(new Set((roles ?? []).map((r) => r.user_id)));
      if (ids.length === 0) return [];
      const { data: profiles } = await supabaseAdmin.from("profiles").select("id,email,full_name").in("id", ids);
      return profiles ?? [];
    },
    send: async (email) => {
      await sendLovableEmail(
        { ...email, from: "Habitoo CRM <noreply@habitoo.ro>", sender_domain: "notify.habitoo.ro", purpose: "transactional" },
        { apiKey },
      );
    },
  });
}

/**
 * Autentificarea apelantului: fie secretul de cron al platformei (Bearer), fie
 * un jeton de unică folosință emis chiar de jobul din baza de date. Ambele cer
 * un acces privilegiat pe care un apelant public nu îl are.
 */
async function authenticate(request: Request): Promise<Response | null> {
  const nonce = request.headers.get("x-cron-nonce");
  if (nonce) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin.rpc("cron_nonce_claim", {
      _purpose: "subscriptions",
      _token: nonce,
    });
    if (data === true) return null;
    return new Response("Unauthorized", { status: 401 });
  }
  return authenticateCronRequest(request);
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export const Route = createFileRoute("/api/public/cron/subscriptions")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const unauthorized = await authenticate(request);
        if (unauthorized) return unauthorized;

        // Jobul din bază a oprit deja accesul și a scris notificările; ruta este chemată numai pentru emailuri.
        const payload = (await request.json().catch(() => ({}))) as { emailsOnly?: boolean };
        try {
          if (payload.emailsOnly === true) {
            const { emailsSent } = await sendPendingExpiredEmails();
            return json({ ok: true, emailsOnly: true, emailsSent });
          }

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data, error } = await supabaseAdmin.rpc("subscription_enforce_daily");
          if (error) return json({ ok: false, error: error.message }, 500);
          const result = (data ?? {}) as { suspended?: { id: string }[] };
          const { emailsSent } = await sendPendingExpiredEmails();
          return json({ ok: true, suspended: (result.suspended ?? []).length, emailsSent });
        } catch (problem) {
          return json({ ok: false, error: problem instanceof Error ? problem.message : "Eroare" }, 500);
        }
      },
    },
  },
});

// Lucrul continuă prin waitUntil chiar dacă apelantul închide conexiunea; răspunsul rămâne același.
keepRouteHandlersAlive(Route);
