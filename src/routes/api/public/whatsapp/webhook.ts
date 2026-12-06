/**
 * WhatsApp Business — webhook Meta.
 * GET: verificarea abonării (hub.verify_token). POST: notificări semnate cu App Secret.
 * Public din necesitate; încrederea vine doar din token și din semnătură.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/whatsapp/webhook")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = process.env["WHATSAPP_WEBHOOK_VERIFY_TOKEN"]?.trim();
        if (!token) return new Response("not configured", { status: 503 });
        const { verifyWebhookChallenge } = await import("@/lib/whatsapp/core");
        const challenge = verifyWebhookChallenge(new URL(request.url).searchParams, token);
        if (challenge === null) return new Response("forbidden", { status: 403 });
        return new Response(challenge, { status: 200, headers: { "content-type": "text/plain", "cache-control": "no-store" } });
      },
      POST: async ({ request }) => {
        const [{ handleWhatsappWebhookPost }, { runAfterResponse }] = await Promise.all([
          import("@/lib/whatsapp/whatsapp.server"),
          import("@/lib/after-response"),
        ]);
        return handleWhatsappWebhookPost(request, {
          appSecret: process.env["META_APP_SECRET"]?.trim() || null,
          getDb: async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin,
          after: runAfterResponse,
        });
      },
    },
  },
});
