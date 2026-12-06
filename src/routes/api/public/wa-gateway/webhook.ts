/**
 * WhatsApp prin gateway propriu — evenimentele sesiunilor și ale mesajelor.
 * Public din necesitate; încrederea vine doar din semnătura HMAC cu `WA_GATEWAY_WEBHOOK_SECRET`.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/wa-gateway/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleGatewayWebhookPost } = await import("@/lib/whatsapp/gateway-webhook.server");
        return handleGatewayWebhookPost(request, {
          secret: process.env["WA_GATEWAY_WEBHOOK_SECRET"]?.trim() || null,
          getDb: async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin,
        });
      },
    },
  },
});
