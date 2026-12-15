import { createFileRoute } from "@tanstack/react-router";
import { UNSUBSCRIBE_TOKEN_RE } from "@/lib/announcements/content";

// NL1 — dezabonare cu un clic (RFC 8058, List-Unsubscribe-Post) de la noutățile Habitoo. Idempotent.
export const Route = createFileRoute("/api/public/announcements/unsubscribe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = new URL(request.url).searchParams.get("token") ?? "";
        if (!UNSUBSCRIBE_TOKEN_RE.test(token)) return new Response("Not found", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await supabaseAdmin.rpc("agency_announcement_unsubscribe", { _token: token, _subscribe: false });
        if (error) return new Response("Error", { status: 500 });
        return data === true ? new Response("Unsubscribed", { status: 200 }) : new Response("Not found", { status: 404 });
      },
    },
  },
});
