import { type Href, router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Linking, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/app/Icon";
import { LoadError } from "@/components/app/LoadError";
import { Segments } from "@/components/app/Segments";
import { SkeletonRows } from "@/components/app/Skeleton";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { useNow } from "@/components/native";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { type Notice, noticeRoute } from "@/lib/inbox";
import { ticketNoticeRoute } from "@/lib/admin";
import { collabNoticeRoute } from "@/lib/collaboration";
import { readable } from "@/lib/layout";
import {
  type ChatNotice,
  chatNotices,
  entryRows,
  NOTICE_EMPTY,
  NOTICE_TABS,
  nextNoticeOffset,
  type NoticeTab,
  NOTICE_TONE_LABEL,
  noticeDisplay,
  noticeEntries,
  noticeLeadId,
  noticesFor,
  noticeTime,
  noticeTone,
  noticeToneIcon,
  portalAfterRead,
  type PortalDay,
  portalNotices,
  type PortalNotices,
  portalSummary,
  portalTabCount,
  unreadTabCount,
} from "@/lib/notices";
import { call, whatsapp } from "@/lib/screen";
import { problemText, useStore } from "@/lib/store";
import { useChrome, useThemeColors, useWaitingTones } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** The agent's notifications, the same ones as on the site, in three lists. Opening one marks it read. */
export default function NotificationsScreen() {
  const store = useStore();
  const colors = useThemeColors();
  const tones = useWaitingTones();
  const insets = useSafeAreaInsets();
  const chrome = useChrome();
  const toast = useToast();
  const now = useNow("minute");
  const [tab, setTab] = useState<NoticeTab>("main");
  // What the CRM sent for the current list, unfiltered; `nextNoticeOffset` turns it into the offset of the next page.
  const [items, setItems] = useState<Notice[] | null>(null);
  // Portal notifications, folded into one row; kept across lists so opening one on „Portaluri” shows on the row.
  const [portal, setPortal] = useState<PortalNotices | null>(null);
  // The days' portal news, counted by the CRM; null from an older server, which leaves the one summary row.
  const [days, setDays] = useState<PortalDay[] | null>(null);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const { fetchNotifications, markNotificationsRead, fetchWhatsappInbox, loadLead } = store;
  // Only the answer to the latest request for the current list is shown.
  const request = useRef(0);
  // Unread WhatsApp conversations sit among the notifications, as in the model; read again whenever the screen comes back.
  const [chats, setChats] = useState<ChatNotice[]>([]);
  const connected = store.inbox.whatsappConnected;
  useFocusEffect(
    useCallback(() => {
      let live = true;
      if (connected) {
        fetchWhatsappInbox()
          .then((list) => {
            if (live) setChats(chatNotices(list.conversations));
          })
          .catch(() => undefined);
      } else setChats([]);
      return () => {
        live = false;
      };
    }, [connected, fetchWhatsappInbox]),
  );

  const load = useCallback(() => {
    const mine = ++request.current;
    setFailed(null);
    setItems(null);
    setMore(false);
    setLoadingMore(false);
    fetchNotifications(0, tab)
      .then((page) => {
        if (mine !== request.current) return;
        setItems(page.notifications);
        setMore(page.hasMore);
        if (tab !== "portal") {
          setPortal(page.portal);
          setDays(page.portalDays);
        }
      })
      .catch((error: unknown) => {
        if (mine === request.current) setFailed(problemText(error, "Notificările nu au putut fi încărcate. Verifică internetul și încearcă din nou."));
      });
  }, [fetchNotifications, tab]);

  useEffect(load, [load]);

  const loadMore = () => {
    if (!items || !more || loadingMore) return;
    const mine = request.current;
    setLoadingMore(true);
    fetchNotifications(nextNoticeOffset(tab, items), tab)
      .then((page) => {
        if (mine !== request.current) return;
        setItems((before) => [...(before ?? []), ...page.notifications.filter((n) => !(before ?? []).some((b) => b.id === n.id))]);
        setMore(page.hasMore);
      })
      .catch(() => undefined)
      .finally(() => {
        if (mine === request.current) setLoadingMore(false);
      });
  };

  const markRead = (opened: Notice | undefined) => {
    const before = items;
    const portalBefore = portal;
    const daysBefore = days;
    // Shown as read at once; put back if the CRM refuses.
    setItems((list) => (list ? list.map((n) => (!opened || n.id === opened.id ? { ...n, read: true } : n)) : list));
    setPortal((counts) => portalAfterRead(counts, opened));
    if (!opened) setDays((list) => (list ? list.map((day) => ({ ...day, unread: false })) : list));
    markNotificationsRead(opened ? [opened.id] : undefined).catch((error: unknown) => {
      setItems(before);
      setPortal(portalBefore);
      setDays(daysBefore);
      toast.show({ message: problemText(error, "Notificarea nu a putut fi marcată ca citită") });
    });
  };

  const open = (notice: Notice) => {
    if (!notice.read) markRead(notice);
    const route = noticeRoute(notice.opens) ?? collabNoticeRoute(notice) ?? ticketNoticeRoute(notice);
    if (route) router.push(route as Href);
    else if (notice.webUrl) Linking.openURL(notice.webUrl).catch(() => toast.show({ message: "Pagina nu a putut fi deschisă" }));
  };

  // The app filters too, so the lists are right with a server that does not know `filter` yet.
  const shown = useMemo(() => (items ? noticesFor(tab, items) : []), [items, tab]);
  const portals = useMemo(() => portalNotices(days), [days]);
  const rows = useMemo(() => entryRows(noticeEntries(tab, shown, items ? chats : [], items ? portals : []), now), [tab, shown, items, chats, portals, now]);
  // A new lead's notification carries Sună and WhatsApp; the phone number comes from the lead, asked for when not at hand.
  const leadOf = (id: string) => store.leads.find((lead) => lead.id === id) ?? store.leadDetail(id) ?? null;
  const asked = useRef(new Set<string>());
  useEffect(() => {
    const waitingLeads = shown.map(noticeLeadId).filter((id): id is string => id !== null);
    for (const id of waitingLeads.slice(0, 3)) {
      if (asked.current.has(id) || store.leads.some((lead) => lead.id === id) || store.leadDetail(id)) continue;
      asked.current.add(id);
      // A lead that could not be read is asked for again the next time the list is drawn.
      loadLead(id).catch(() => asked.current.delete(id));
    }
  }, [shown, store, loadLead]);
  const summary = items ? portalSummary(tab, portal, days) : null;
  const unread = (items ?? []).some((n) => !n.read) || (portal?.unread ?? 0) > 0;
  const empty = NOTICE_EMPTY[tab];
  // „Portaluri” carries its unread count once the days' rows replace the summary row, so nothing unread goes unmarked.
  const tabs = NOTICE_TABS.map((option) =>
    option.value === "unread"
      ? { ...option, count: unreadTabCount(store.inbox.notifications, portal, chats.length + portals.filter((row) => row.unread).length) }
      : option.value === "portal"
        ? { ...option, count: portalTabCount(portal, days) }
        : option,
  );

  return (
    <View className="flex-1 bg-background">
      <TopBar flush>
        <TopBarTitle>Notificări</TopBarTitle>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Marchează toate ca citite"
          accessibilityState={{ disabled: !unread }}
          disabled={!unread}
          onPress={() => markRead(undefined)}
          className={cn("h-[44px] w-[44px] items-center justify-center rounded-full active:opacity-60", !unread && "opacity-40")}
        >
          <Icon name="checks" size={22} color={colors.foreground} weight={2} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Setări notificări"
          onPress={() => router.push("/notification-settings")}
          className="h-[44px] w-[44px] items-center justify-center rounded-full active:opacity-60"
        >
          <Icon name="sliders" size={22} color={colors.foreground} weight={2} />
        </Pressable>
      </TopBar>
      <FlatList
        data={failed ? [] : rows}
        keyExtractor={(row) => row.key}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24 }]}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={
          <View>
            <Segments label="Filtru" options={tabs} value={tab} onChange={(value: NoticeTab) => setTab(value)} />
            {summary && !failed ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${summary.title}, ${summary.subtitle}`}
                accessibilityHint="Arată notificările despre portaluri"
                onPress={() => setTab("portal")}
                className="mt-[12px] flex-row items-center gap-[12px] rounded-[18px] bg-card px-[14px] py-[12px] active:opacity-80"
              >
                <View className="h-[40px] w-[40px] items-center justify-center rounded-full" style={{ backgroundColor: summary.unread ? chrome.danger : colors.secondary }}>
                  <Icon name="globe" size={20} color={summary.unread ? colors.destructive : colors.mutedForeground} weight={1.9} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className={cn("text-[15.5px] leading-[21px] text-foreground", summary.unread ? "font-mb" : "font-ms")}>{summary.title}</Text>
                  <Text className="font-m text-[13.5px] leading-[18px] text-muted-foreground">{summary.subtitle}</Text>
                </View>
                <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
              </Pressable>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          failed ? (
            <View className="mx-[-20px]">
              <LoadError message={failed} onRetry={load} />
            </View>
          ) : !items ? (
            <View className="mx-[-20px]">
              <SkeletonRows className="mt-inset" count={6} />
            </View>
          ) : (
            <View className="mt-[14px] rounded-[18px] bg-card px-[16px] py-[20px]">
              <Text className="text-center font-mb text-[16px] leading-[22px] text-foreground">{empty.title}</Text>
              {empty.description ? <Text className="mt-[2px] text-center font-m text-[13.5px] leading-[18px] text-muted-foreground">{empty.description}</Text> : null}
            </View>
          )
        }
        ListFooterComponent={loadingMore ? <ActivityIndicator className="my-inset" color={colors.mutedForeground} /> : undefined}
        renderItem={({ item: row, index }) => {
          if (row.type === "day") {
            return (
              <Text accessibilityRole="header" className={cn("pb-[8px] font-mb text-[13px] leading-[18px] text-muted-foreground", index === 0 ? "pt-[14px]" : "pt-[16px]")}>
                {row.title}
              </Text>
            );
          }
          if (row.type === "chat") {
            const chat = row.chat;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Necitit. ${chat.name} ți-a scris${chat.text ? `. ${chat.text}` : ""}`}
                onPress={() =>
                  router.push({
                    pathname: "/whatsapp/thread",
                    params: { phone: chat.phone, name: chat.name, ...(chat.contactId ? { openContact: chat.contactId } : {}), ...(chat.leadId ? { openLead: chat.leadId } : {}), ...(chat.waName ? { waName: chat.waName } : {}) },
                  })
                }
                className={cn("flex-row gap-[12px] rounded-[18px] bg-card px-[14px] py-[12px] active:opacity-80", !row.first && "mt-[8px]")}
              >
                <View className="h-[40px] w-[40px] items-center justify-center rounded-full" style={{ backgroundColor: tones.green.circle }}>
                  <Icon name="chat" size={20} color={tones.green.icon} weight={1.9} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="font-mb text-[15.5px] leading-[21px] text-foreground">{chat.name} ți-a scris</Text>
                  {chat.text ? (
                    <Text className="font-m text-[13.5px] leading-[18px] text-muted-foreground" numberOfLines={2}>
                      „{chat.text}”
                    </Text>
                  ) : null}
                  <Text className="font-ms text-[12.5px] leading-[18px] text-muted-foreground">{noticeTime(chat.at, now)} · WhatsApp</Text>
                </View>
                <View accessible={false} className="mt-[6px] h-[10px] w-[10px] rounded-full bg-brass-text" />
              </Pressable>
            );
          }
          if (row.type === "portal") {
            const news = row.portal;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${news.unread ? "Necitită. " : ""}${news.title}. ${news.body}`}
                accessibilityHint="Arată notificările despre portaluri"
                onPress={() => setTab("portal")}
                className={cn("flex-row gap-[12px] rounded-[18px] bg-card px-[14px] py-[12px] active:opacity-80", news.failed && "items-center", !row.first && "mt-[8px]")}
              >
                <View className="h-[40px] w-[40px] items-center justify-center rounded-full" style={{ backgroundColor: news.failed ? chrome.danger : colors.secondary }}>
                  <Icon name="globe" size={20} color={news.failed ? colors.destructive : colors.mutedForeground} weight={1.9} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className={cn("text-[15.5px] leading-[21px] text-foreground", news.unread ? "font-mb" : "font-ms")}>{news.title}</Text>
                  <Text className="font-m text-[13.5px] leading-[18px] text-muted-foreground">{news.body}</Text>
                  <Text className="font-ms text-[12.5px] leading-[18px] text-muted-foreground">{noticeTime(news.at, now)}</Text>
                </View>
                {news.failed ? (
                  <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
                ) : news.unread ? (
                  <View accessible={false} className="mt-[6px] h-[10px] w-[10px] rounded-full bg-brass-text" />
                ) : null}
              </Pressable>
            );
          }
          const item = row.notice;
          const route = noticeRoute(item.opens) ?? collabNoticeRoute(item) ?? ticketNoticeRoute(item);
          const shown = noticeDisplay(item);
          // A success is green and an error red, read or not; other news keep the colour of their kind while unread.
          const toneName = shown.tone === "success" ? "green" : item.read ? null : (noticeTone(item.kind) ?? "copper");
          const tone = shown.tone === "error" ? { circle: chrome.danger, icon: colors.destructive } : toneName ? tones[toneName] : null;
          const toneWord = NOTICE_TONE_LABEL[shown.tone];
          const leadId = noticeLeadId(item);
          const lead = leadId ? leadOf(leadId) : null;
          const phone = lead?.phone?.trim() || null;
          const label = `${item.read ? "" : "Necitită. "}${toneWord ? `${toneWord}: ` : ""}${shown.title}${shown.detail ? `. ${shown.detail}` : ""}`;
          const body = (
            <>
              <View className="h-[40px] w-[40px] items-center justify-center rounded-full" style={{ backgroundColor: tone ? tone.circle : colors.secondary }}>
                <Icon name={noticeToneIcon(shown.tone, item.kind)} size={20} color={tone ? tone.icon : colors.mutedForeground} weight={1.9} />
              </View>
              <View className="min-w-0 flex-1">
                <Text className={cn("text-[15.5px] leading-[21px] text-foreground", item.read ? "font-ms" : "font-mb")}>{shown.title}</Text>
                {shown.detail ? (
                  <Text className="font-m text-[13.5px] leading-[18px] text-muted-foreground" numberOfLines={5}>
                    {shown.detail}
                  </Text>
                ) : null}
                <Text className="font-ms text-[12.5px] leading-[18px] text-muted-foreground">
                  {noticeTime(item.createdAt, now)}
                  {!route && item.webUrl ? " · se deschide pe site" : ""}
                </Text>
              </View>
              {item.read ? null : <View accessible={false} className="mt-[6px] h-[10px] w-[10px] rounded-full bg-brass-text" />}
            </>
          );
          if (!lead || !phone) {
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={label}
                onPress={() => open(item)}
                className={cn("flex-row gap-[12px] rounded-[18px] bg-card px-[14px] py-[12px] active:opacity-80", !row.first && "mt-[8px]")}
              >
                {body}
              </Pressable>
            );
          }
          // A new lead with a phone number: the card also answers on the spot, as in the model.
          return (
            <View className={cn("gap-[10px] rounded-[18px] bg-card px-[14px] py-[12px]", !row.first && "mt-[8px]")}>
              <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => open(item)} className="flex-row gap-[12px] active:opacity-80">
                {body}
              </Pressable>
              <View className="flex-row gap-[8px]">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Sună-l pe ${lead.name}`}
                  onPress={() => call(phone)}
                  className="h-[44px] flex-1 flex-row items-center justify-center gap-[8px] rounded-[14px] bg-primary active:opacity-80"
                >
                  <Icon name="phone" size={18} color={colors.primaryForeground} weight={2} />
                  <Text className="font-mb text-[15px] leading-[21px] text-primary-foreground">Sună</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Scrie-i lui ${lead.name} pe WhatsApp`}
                  onPress={() => (connected ? router.push({ pathname: "/whatsapp/thread", params: { leadId: lead.id, name: lead.name } }) : whatsapp(phone))}
                  className="h-[44px] flex-1 flex-row items-center justify-center gap-[8px] rounded-[14px] bg-secondary active:opacity-80"
                >
                  <Icon name="chat" size={18} color={colors.foreground} weight={2} />
                  <Text className="font-mb text-[15px] leading-[21px] text-foreground">WhatsApp</Text>
                </Pressable>
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}
