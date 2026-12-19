import { createFileRoute } from "@tanstack/react-router";

import { WhatsappInbox } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers } from "@/lib/api-route";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";
import { isoOrNull, whatsappStatus } from "@/lib/mobile-inbox";
import { mapInboxRow } from "@/lib/whatsapp/inbox";

export const Route = createFileRoute("/api/public/mobile/whatsapp")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileWhatsappInbox",
        summary: "Conversațiile WhatsApp ale agentului (doar ale lui), cu numele din CRM și numărul de necitite.",
        output: WhatsappInbox,
        handler: async ({ supabase, userId }) => {
          await assertMobileOrgActive(userId);
          // Funcția din bază filtrează explicit pe utilizatorul curent: nimeni nu vede conversațiile altcuiva.
          const [conn, rows] = await Promise.all([
            supabase.from("whatsapp_connections").select("provider,status").eq("user_id", userId).maybeSingle(),
            supabase.rpc("whatsapp_inbox"),
          ]);
          if (rows.error) throw apiError(400, "Conversațiile WhatsApp nu au putut fi încărcate.");
          return {
            connected: conn.data?.status === "connected",
            viaQr: conn.data?.provider === "web_gateway",
            conversations: ((rows.data ?? []) as Record<string, unknown>[]).map(mapInboxRow).map((c) => ({
              phone: c.phone,
              name: c.name,
              waName: c.waName,
              contactId: c.contactId,
              leadId: c.leadId,
              lastAt: isoOrNull(c.lastAt),
              unread: c.unread,
              lastText: c.last.text,
              lastMine: c.last.direction === "outbound",
              lastStatus: whatsappStatus(c.last.status),
            })),
          };
        },
      }),
    ),
  },
});
