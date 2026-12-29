import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { ListNotificationsInput, ListNotificationsOutput } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { phoneLinkBase } from "@/lib/mobile-links";
import { notificationPlatform } from "@/lib/mobile-platform";
import {
  NON_PORTAL_NOTIFICATION_FILTER,
  NOTIFICATION_TYPE_FILTER,
  NOTIFICATIONS_PAGE,
  notificationCollaboration,
  notificationKind,
  notificationOpens,
  notificationWebUrl,
  PORTAL_DAY_TYPES,
  PORTAL_DAYS_READ_LIMIT,
  PORTAL_DAYS_WINDOW,
  PORTAL_NOTIFICATION_PATTERN,
  bucharestDay,
  portalDayGroups,
  republishBatchId,
  type PortalDayRow,
  type RepublishReport,
} from "@/lib/mobile-inbox";

import { notificationTicket } from "@/lib/mobile-admin";
import { notificationDisplay } from "@/lib/notification-display";

const PORTAL_DAYS_PAGE = 1000;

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
          // Rezumatul pe zile: aceleași notificări ca lista „Portaluri” (ale agentului, nerezolvate), doar tipurile grupate.
          // Rapoartele republicărilor se citesc cu drepturile agentului. Orice eroare dă `null`, fără să strice lista.
          const portalDays = async () => {
            if (!wantsPortal) return null;
            try {
              const now = Date.now();
              const since = new Date(now - (PORTAL_DAYS_WINDOW + 1) * 86_400_000).toISOString();
              const found: PortalDayRow[] = [];
              let truncated = false;
              for (let from = 0; ; from += PORTAL_DAYS_PAGE) {
                const { data, error } = await supabase
                  .from("notifications")
                  .select("id,type,link,read_at,created_at,portal_property_id,portal_key")
                  .eq("user_id", userId)
                  .is("resolved_at", null)
                  .in("type", [...PORTAL_DAY_TYPES])
                  .gte("created_at", since)
                  .order("created_at", { ascending: false })
                  .order("id", { ascending: false })
                  .range(from, from + PORTAL_DAYS_PAGE - 1);
                if (error) return null;
                found.push(...(data ?? []));
                if ((data ?? []).length < PORTAL_DAYS_PAGE) break;
                if (found.length >= PORTAL_DAYS_READ_LIMIT) {
                  truncated = true;
                  break;
                }
              }
              const batchIds = [...new Set(found.map((row) => (row.type === "portal_republish_done" ? republishBatchId(row.link) : null)).filter((id): id is string => id !== null))];
              const reports = new Map<string, RepublishReport>();
              for (let i = 0; i < batchIds.length; i += 100) {
                const { data, error } = await supabase
                  .from("portal_republish_batches")
                  .select("id,succeeded,failed")
                  .in("id", batchIds.slice(i, i + 100));
                if (error) continue;
                for (const batch of data ?? []) reports.set(batch.id.toLowerCase(), { succeeded: batch.succeeded ?? 0, failed: batch.failed ?? 0 });
              }
              const last = found[found.length - 1];
              return portalDayGroups(found, reports, now, { unreadOnly: filter === "unread", incompleteDay: truncated && last ? bucharestDay(last.created_at) : null });
            } catch {
              return null;
            }
          };
          const [list, count, portal, days] = await Promise.all([
            page
              .order("created_at", { ascending: false })
              .order("id", { ascending: false })
              .range(offset, offset + NOTIFICATIONS_PAGE),
            supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("resolved_at", null).is("read_at", null).or(NOTIFICATION_TYPE_FILTER),
            portalSummary(),
            portalDays(),
          ]);
          if (list.error) throw list.error;
          const base = phoneLinkBase(request);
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
                collaboration: notificationCollaboration(row.link),
                display: notificationDisplay(row),
                ticket: notificationTicket(row.link),
                platform: notificationPlatform(row.link),
              };
            }),
            hasMore: rows.length > NOTIFICATIONS_PAGE,
            unread: count.count ?? 0,
            portal,
            portalDays: days,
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
