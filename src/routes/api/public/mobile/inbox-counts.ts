import { createFileRoute } from "@tanstack/react-router";

import { InboxCounts } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { ownLeadsFilter } from "@/lib/mobile-api";
import { currentOrg } from "@/lib/mobile-api.server";
import { NOTIFICATION_TYPE_FILTER, TO_SIGN_STATUSES, toSignCount } from "@/lib/mobile-inbox";

type Db = Parameters<typeof currentOrg>[0];

/** Lead-urile „Nou” ale agentului, cu filtrele din `listMobileLeads`; o eroare dă 0 și `null`. */
async function newLeadCounts(supabase: Db, org: string, userId: string): Promise<{ newLeads: number; oldestNewLeadAt: string | null }> {
  try {
    const { data, count, error } = await supabase
      .from("leads")
      .select("created_at", { count: "exact" })
      .eq("organization_id", org)
      .is("deleted_at", null)
      .or(ownLeadsFilter(userId))
      .eq("stage", "new")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(1);
    if (error) return { newLeads: 0, oldestNewLeadAt: null };
    const oldest = data?.[0]?.created_at;
    const at = oldest ? new Date(oldest) : null;
    return { newLeads: count ?? 0, oldestNewLeadAt: at && !Number.isNaN(at.getTime()) ? at.toISOString() : null };
  } catch {
    return { newLeads: 0, oldestNewLeadAt: null };
  }
}

/** Potrivirile noi; vizibilitatea vine din RLS-ul apelantului, ca în `listMobileMatchAlerts`. */
async function newMatchCount(supabase: Db): Promise<number> {
  try {
    const { count, error } = await supabase.from("active_match_alerts").select("id", { count: "exact", head: true }).eq("status", "new");
    return error ? 0 : (count ?? 0);
  } catch {
    return 0;
  }
}

export const Route = createFileRoute("/api/public/mobile/inbox-counts")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileInboxCounts",
        summary: "Insignele din aplicație: notificări necitite, conversații WhatsApp necitite, lead-uri noi, potriviri noi și contracte de semnat ale agentului.",
        output: InboxCounts,
        handler: async ({ supabase, userId }) => {
          const waiting = (async () => {
            const org = await currentOrg(supabase).catch(() => null);
            if (!org) return { newLeads: 0, oldestNewLeadAt: null, newMatches: 0, toSign: 0 };
            const [leads, newMatches, toSign] = await Promise.all([newLeadCounts(supabase, org, userId), newMatchCount(supabase), toSignCount(() => supabase.from("contracts").select("id", { count: "exact", head: true }).in("status", [...TO_SIGN_STATUSES]))]);
            return { ...leads, newMatches, ...(toSign === undefined ? {} : { toSign }) };
          })();
          const [notes, conn, pending] = await Promise.all([
            supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("resolved_at", null).is("read_at", null).or(NOTIFICATION_TYPE_FILTER),
            supabase.from("whatsapp_connections").select("status").eq("user_id", userId).maybeSingle(),
            waiting,
          ]);
          let whatsapp = 0;
          if (conn.data) {
            const { data, error } = await supabase.rpc("whatsapp_unread_conversations");
            whatsapp = error ? 0 : Number(data ?? 0) || 0;
          }
          return { notifications: notes.count ?? 0, whatsapp, whatsappConnected: conn.data?.status === "connected", ...pending };
        },
      }),
    ),
  },
});
