import { createFileRoute } from "@tanstack/react-router";

import { InboxCounts } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { NOTIFICATION_TYPE_FILTER } from "@/lib/mobile-inbox";

export const Route = createFileRoute("/api/public/mobile/inbox-counts")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileInboxCounts",
        summary: "Insignele din aplicație: notificări necitite și conversații WhatsApp necitite ale agentului.",
        output: InboxCounts,
        handler: async ({ supabase, userId }) => {
          const [notes, conn] = await Promise.all([
            supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("resolved_at", null).is("read_at", null).or(NOTIFICATION_TYPE_FILTER),
            supabase.from("whatsapp_connections").select("status").eq("user_id", userId).maybeSingle(),
          ]);
          let whatsapp = 0;
          if (conn.data) {
            const { data, error } = await supabase.rpc("whatsapp_unread_conversations");
            whatsapp = error ? 0 : Number(data ?? 0) || 0;
          }
          return { notifications: notes.count ?? 0, whatsapp, whatsappConnected: conn.data?.status === "connected" };
        },
      }),
    ),
  },
});
