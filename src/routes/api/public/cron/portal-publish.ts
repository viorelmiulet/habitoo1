/**
 * Workerul publicării pe portaluri (`portal_publish_jobs`). Pornit la înscriere
 * și de cron-ul armat cât timp există joburi active.
 */
import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { keepAliveUntilSettled } from "@/lib/after-response";

async function authenticate(request: Request): Promise<Response | null> {
  const nonce = request.headers.get("x-cron-nonce");
  if (nonce) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin.rpc("cron_nonce_claim", {
      _purpose: "portal_publish",
      _token: nonce,
    });
    if (data === true) return null;
    return new Response("Unauthorized", { status: 401 });
  }
  return authenticateCronRequest(request);
}

export const Route = createFileRoute("/api/public/cron/portal-publish")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const unauthorized = await authenticate(request);
        if (unauthorized) return unauthorized;
        // Lucrul continuă prin waitUntil chiar dacă pg_net închide conexiunea; răspunsul rămâne același.
        const work = runPortalPublishRequest();
        keepAliveUntilSettled(work);
        return work;
      },
    },
  },
});

export async function runPortalPublishRequest(): Promise<Response> {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runPortalPublishWorker } = await import("@/lib/portals/publish-jobs.server");
        const { applyPortalSelectionForOrg, executeListingAction } = await import("@/lib/portals.functions");
        const { runRepublishJob, refreshRepublishBatches } = await import("@/lib/portals/republish.server");
        const { recoverPortalRelay } = await import("@/lib/portals/relay-health.server");
        const relayRecovery = recoverPortalRelay(supabaseAdmin);
        const { recoverLaCheieImageLimitJobs } = await import("@/lib/portals/lacheie/recovery.server");
        await recoverLaCheieImageLimitJobs(supabaseAdmin).catch(() =>
          console.error("[lacheie] reluarea limitei de poze a eșuat"),
        );
        const result = await runPortalPublishWorker(supabaseAdmin, async (job) => {
          if (job.portal_key === "mvaimobiliare" && !job.enabled) {
            const { runMvaWithdrawalJob } = await import("@/lib/portals/mvaimobiliare/withdraw.server");
            return runMvaWithdrawalJob(supabaseAdmin, job, executeListingAction);
          }
          if (job.portal_key === "mvaimobiliare" && job.mva_sync_id) {
            const { runMvaInitialPublishJob } = await import("@/lib/portals/mvaimobiliare/sync.server");
            return runMvaInitialPublishJob(supabaseAdmin, job, executeListingAction);
          }
          if (job.operation === "update") {
            const { runContactUpdateJob } = await import("@/lib/portals/contact-update.server");
            return runContactUpdateJob(supabaseAdmin, job, input => executeListingAction(input));
          }
          // Republicare: retrimite anunțul existent; selecțiile respinse se reîncearcă o dată ca publicare nouă.
          if (job.operation === "republish") {
            return runRepublishJob(supabaseAdmin, job, (input) => executeListingAction(input), { retryFailed: true });
          }
          // imoradar24 (acțiune unică): doar `promote_imoradar = true`, fără republicare.
          if (job.operation === "imoradar") {
            const { runImoradarBackfillJob } = await import("@/lib/portals/imobiliare/imoradar-auto.server");
            return runImoradarBackfillJob(supabaseAdmin, job);
          }
          // A confirmed Ofera resend is single-use, including after a lost Worker lease.
          // Consume durable intent before any non-idempotent remote create.
          if (job.portal_key === "ofera" && job.ofera_intent === "resend") {
            const { error } = await supabaseAdmin.from("portal_publish_jobs").update({ ofera_intent: null }).eq("id", job.id).eq("status", "running");
            if (error) return { portalId: "ofera", ok: false, message: "Confirmarea retrimiterii Ofera nu a putut fi înregistrată.", code: "INVALID_REQUEST" };
          }
          const out = await applyPortalSelectionForOrg({
            organizationId: job.organization_id,
            superadmin: job.superadmin,
            actorId: job.requested_by,
            ...(job.enabled ? {} : { deselectedAtEnqueue: true }),
            data: {
              propertyId: job.property_id,
              selections: [
                {
                  portalId: job.portal_key,
                  enabled: job.enabled,
                  ...(job.portal_key === "ofera" && job.ofera_intent ? { oferaIntent: job.ofera_intent } : {}),
                  ...(job.promoted !== null ? { promoted: job.promoted } : {}),
                  ...(job.imobiliare_promotions ? { imobiliarePromotions: job.imobiliare_promotions } : {}),
                  ...(job.imobiliare_mode ? { imobiliareMode: job.imobiliare_mode } : {}),
                },
              ],
              syncExisting: job.sync_existing,
            },
          });
          return out.results.find((r) => r.portalId === job.portal_key) ?? null;
        });
        const { runDevelopmentWorker } = await import("@/lib/portals/storia/development.server");
        await runDevelopmentWorker(supabaseAdmin);
        // PR1: promovările unităților din ansambluri, în loturi mici; o eroare aici nu oprește restul lucrătorului.
        const { runStoriaPromotions } = await import("@/lib/portals/storia/promotions.server");
        await runStoriaPromotions(supabaseAdmin).catch(() => console.error("[storia] coada de promovări nu a putut avansa"));
        const { runMvaInitialSyncTick } = await import("@/lib/portals/mvaimobiliare/sync.server");
        await runMvaInitialSyncTick(supabaseAdmin).catch(() => console.error("[mvaimobiliare] sincronizarea nu a putut avansa"));
        await relayRecovery;
        await refreshRepublishBatches(supabaseAdmin).catch((e: unknown) =>
          console.error("[portal-republish] progresul nu a putut fi actualizat", String(e).slice(0, 200)),
        );
        return new Response(JSON.stringify({ ok: true, ...result }), {
          headers: { "Content-Type": "application/json" },
        });
}
