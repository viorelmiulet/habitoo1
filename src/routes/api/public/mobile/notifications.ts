import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { ListNotificationsInput, ListNotificationsOutput } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import {
  NON_PORTAL_NOTIFICATION_FILTER,
  NOTIFICATION_TYPE_FILTER,
  NOTIFICATIONS_PAGE,
  notificationKind,
  notificationOpens,
  notificationWebUrl,
  PORTAL_NOTIFICATION_PATTERN,
} from "@/lib/mobile-inbox";

export const Route = createFileRoute("/api/public/mobile/notifications")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileNotifications",
        summary: "Notificările agentului, aceleași ca pe site, cele mai noi întâi.",
        input: ListNotificationsInput,
        output: ListNotificationsOutput,
        handler: async ({ input, supabase, userId, request }) => {
          const offset = input.offset ?? 0;
          const filter = input.filter;
          // Regulile comune: ale agentului, nerezolvate, fără tipul ascuns de NOTIFICATION_TYPE_FILTER.
          // O notificare de portal are mereu tip, deci acolo filtrul comun înseamnă doar „nu portal_publish_done”;
          // una care nu e de portal trece oricum de el. Așa fiecare interogare are un singur `or`.
          let page = supabase.from("notifications").select("id,type,title,body,link,read_at,created_at").eq("user_id", userId).is("resolved_at", null);
          if (filter === "portal") page = page.filter("type", "match", PORTAL_NOTIFICATION_PATTERN).neq("type", "portal_publish_done");
          else if (filter === "main" || filter === "unread") page = page.or(NON_PORTAL_NOTIFICATION_FILTER);
          else page = page.or(NOTIFICATION_TYPE_FILTER);
          if (filter === "unread") page = page.is("read_at", null);
          const portalCount = (unreadOnly: boolean) => {
            const query = supabase
              .from("notifications")
              .select("id", { count: "exact", head: true })
              .eq("user_id", userId)
              .is("resolved_at", null)
              .filter("type", "match", PORTAL_NOTIFICATION_PATTERN)
              .neq("type", "portal_publish_done");
            return unreadOnly ? query.is("read_at", null) : query;
          };
          const wantsPortal = offset === 0 && (filter === "main" || filter === "unread");
          const portalSummary = async (): Promise<{ total: number; unread: number } | null> => {
            if (!wantsPortal) return null;
            try {
              const [total, unread] = await Promise.all([portalCount(false), portalCount(true)]);
              if (total.error || unread.error) return null;
              return { total: total.count ?? 0, unread: unread.count ?? 0 };
            } catch {
              return null;
            }
          };
          const [list, count, portal] = await Promise.all([
            page
              .order("created_at", { ascending: false })
              .order("id", { ascending: false })
              .range(offset, offset + NOTIFICATIONS_PAGE),
            supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("resolved_at", null).is("read_at", null).or(NOTIFICATION_TYPE_FILTER),
            portalSummary(),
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
            portal,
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
