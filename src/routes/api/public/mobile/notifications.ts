import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { Notification } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { NOTIFICATION_TYPE_FILTER, NOTIFICATIONS_PAGE, notificationKind, notificationOpens, notificationWebUrl } from "@/lib/mobile-inbox";

export const Route = createFileRoute("/api/public/mobile/notifications")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileNotifications",
        summary: "Notificările agentului, aceleași ca pe site, cele mai noi întâi.",
        input: z.object({ offset: z.number().int().min(0).max(5000).optional() }),
        output: z.object({ notifications: z.array(Notification), hasMore: z.boolean(), unread: z.number() }),
        handler: async ({ input, supabase, userId, request }) => {
          const offset = input.offset ?? 0;
          const [list, count] = await Promise.all([
            supabase
              .from("notifications")
              .select("id,type,title,body,link,read_at,created_at")
              .eq("user_id", userId)
              .is("resolved_at", null)
              .or(NOTIFICATION_TYPE_FILTER)
              .order("created_at", { ascending: false })
              .order("id", { ascending: false })
              .range(offset, offset + NOTIFICATIONS_PAGE),
            supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("resolved_at", null).is("read_at", null).or(NOTIFICATION_TYPE_FILTER),
          ]);
          if (list.error) throw list.error;
          const base = process.env["LOVABLE_SITE_URL"] || new URL(request.url).origin;
          const rows = list.data ?? [];
          return {
            notifications: rows.slice(0, NOTIFICATIONS_PAGE).map((row) => {
              const opens = notificationOpens(row.link);
              return {
                id: row.id,
                kind: notificationKind(row.type),
                title: row.title,
                body: row.body?.trim() || null,
                createdAt: new Date(row.created_at).toISOString(),
                read: Boolean(row.read_at),
                opens,
                webUrl: opens ? null : notificationWebUrl(base, row.link),
              };
            }),
            hasMore: rows.length > NOTIFICATIONS_PAGE,
            unread: count.count ?? 0,
          };
        },
      }),
      apiPost({
        name: "markMobileNotificationsRead",
        summary: "Marchează citite notificările date sau, fără listă, toate notificările necitite ale agentului.",
        input: z.object({ ids: z.array(z.uuid()).min(1).max(200).optional() }),
        output: z.object({ unread: z.number() }),
        handler: async ({ input, supabase, userId }) => {
          let update = supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", userId).is("read_at", null);
          if (input.ids) update = update.in("id", input.ids);
          const { error } = await update;
          if (error) throw error;
          const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("resolved_at", null).is("read_at", null).or(NOTIFICATION_TYPE_FILTER);
          return { unread: count ?? 0 };
        },
      }),
    ),
  },
});
