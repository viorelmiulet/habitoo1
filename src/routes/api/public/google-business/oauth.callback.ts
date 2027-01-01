/**
 * GET /api/public/google-business/oauth/callback — întoarcerea de la Google pentru profilul agenției (GB1).
 * Fără `state` semnat și neexpirat nu se schimbă nimic. Tokenul de reînnoire se salvează criptat; nimic nu se scrie în jurnale.
 */
import { createFileRoute } from "@tanstack/react-router";
import { getCrmUrl } from "@/lib/host";

export const Route = createFileRoute("/api/public/google-business/oauth/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const back = (params: Record<string, string>) => {
          const t = new URL(getCrmUrl("/app/settings"));
          t.searchParams.set("tab", "promotion");
          for (const [k, v] of Object.entries(params)) t.searchParams.set(k, v);
          return new Response(null, { status: 302, headers: { location: t.toString(), "cache-control": "no-store" } });
        };
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { assertReviewDemoAllows } = await import("@/lib/review-demo.server");
          const { handleGoogleBusinessCallback } = await import("@/lib/google-business/google-business.server");
          const result = await handleGoogleBusinessCallback(
            {
              db: supabaseAdmin,
              fetch,
              env: { clientId: process.env["GOOGLE_BUSINESS_CLIENT_ID"], clientSecret: process.env["GOOGLE_BUSINESS_CLIENT_SECRET"] },
              assertDemoAllows: (organizationId) => assertReviewDemoAllows(organizationId, "publish"),
            },
            { state: url.searchParams.get("state"), code: url.searchParams.get("code"), error: url.searchParams.get("error") },
          );
          return back(result.ok ? { gbp: "choose" } : { gbp_error: result.error });
        } catch {
          return back({ gbp_error: "exchange_failed" });
        }
      },
    },
  },
});
