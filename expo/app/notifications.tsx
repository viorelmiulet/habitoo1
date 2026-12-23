import { type Href, router, Stack } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Linking, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LoadError } from "@/components/app/LoadError";
import { SkeletonRows } from "@/components/app/Skeleton";
import { EmptyState, HeaderActions, SegmentedControl, useNow } from "@/components/native";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { type Notice, noticeRoute, noticeSymbol } from "@/lib/inbox";
import { readable } from "@/lib/layout";
import { NOTICE_EMPTY, NOTICE_TABS, nextNoticeOffset, type NoticeTab, noticeRows, noticesFor, noticeTone, portalAfterRead, type PortalNotices, portalSummary } from "@/lib/notices";
import { agoLabel } from "@/lib/schedule";
import { problemText, useStore } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { space, useThemeColors, useWaitingTones } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** The agent's notifications, the same ones as on the site, in three lists. Opening one marks it read. */
export default function NotificationsScreen() {
  const store = useStore();
  const colors = useThemeColors();
  const tones = useWaitingTones();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const now = useNow("minute");
  const [tab, setTab] = useState<NoticeTab>("main");
  // What the CRM sent for the current list, unfiltered; `nextNoticeOffset` turns it into the offset of the next page.
  const [items, setItems] = useState<Notice[] | null>(null);
  // Portal notifications, folded into one row; kept across lists so opening one on „Portaluri” shows on the row.
  const [portal, setPortal] = useState<PortalNotices | null>(null);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const { fetchNotifications, markNotificationsRead } = store;
  // Only the answer to the latest request for the current list is shown.
  const request = useRef(0);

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
        if (tab !== "portal") setPortal(page.portal);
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
    // Shown as read at once; put back if the CRM refuses.
    setItems((list) => (list ? list.map((n) => (!opened || n.id === opened.id ? { ...n, read: true } : n)) : list));
    setPortal((counts) => portalAfterRead(counts, opened));
    markNotificationsRead(opened ? [opened.id] : undefined).catch((error: unknown) => {
      setItems(before);
      setPortal(portalBefore);
      toast.show({ message: problemText(error, "Notificarea nu a putut fi marcată ca citită") });
    });
  };

  const open = (notice: Notice) => {
    if (!notice.read) markRead(notice);
    const route = noticeRoute(notice.opens);
    if (route) router.push(route as Href);
    else if (notice.webUrl) Linking.openURL(notice.webUrl).catch(() => toast.show({ message: "Pagina nu a putut fi deschisă" }));
  };

  // The app filters too, so the lists are right with a server that does not know `filter` yet.
  const shown = useMemo(() => (items ? noticesFor(tab, items) : []), [items, tab]);
  const rows = useMemo(() => noticeRows(shown, now), [shown, now]);
  const summary = items ? portalSummary(tab, portal) : null;
  const unread = (items ?? []).some((n) => !n.read) || (portal?.unread ?? 0) > 0;
  const empty = NOTICE_EMPTY[tab];

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: "Notificări" }} />
      {unread ? <HeaderActions actions={[{ label: "Marchează toate ca citite", icon: "checkmark.circle", android: "done_all", onPress: () => markRead(undefined) }]} /> : <HeaderActions actions={[]} />}
      <FlatList
        data={failed ? [] : rows}
        keyExtractor={(row) => row.key}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[readable, { flexGrow: 1, paddingTop: space.stack, paddingBottom: insets.bottom + space.group }]}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={
          <View>
            <View className="px-margin pb-stack">
              <SegmentedControl options={NOTICE_TABS} value={tab} onChange={(value: NoticeTab) => setTab(value)} />
            </View>
            {summary && !failed ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${summary.title}, ${summary.subtitle}`}
                accessibilityHint="Arată notificările despre portaluri"
                onPress={() => setTab("portal")}
                className="min-h-[64px] flex-row items-center gap-item px-margin py-item active:bg-secondary"
              >
                <View className={cn("h-[40px] w-[40px] items-center justify-center rounded-full", summary.unread ? "bg-brass/20" : "bg-secondary")}>
                  <SymbolView {...symbolProps(noticeSymbol("portal"))} size={20} tintColor={summary.unread ? colors.brassText : colors.mutedForeground} />
                </View>
                <View className="flex-1">
                  <Text className={cn("text-[17px] leading-[22px]", summary.unread ? "font-mb text-foreground" : "font-ms text-foreground")}>{summary.title}</Text>
                  <Text variant="caption" className="mt-inline text-[15px] leading-[20px]">
                    {summary.subtitle}
                  </Text>
                </View>
                {summary.unread ? <View accessible={false} className="h-[10px] w-[10px] rounded-full bg-brass" /> : null}
                <SymbolView {...symbolProps("chevron.right")} size={14} tintColor={colors.mutedForeground} />
              </Pressable>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          failed ? (
            <LoadError message={failed} onRetry={load} />
          ) : !items ? (
            <SkeletonRows className="mt-inset" count={6} />
          ) : (
            <EmptyState title={empty.title} description={empty.description} />
          )
        }
        ListFooterComponent={loadingMore ? <ActivityIndicator className="my-inset" color={colors.mutedForeground} /> : undefined}
        renderItem={({ item: row }) => {
          if (row.type === "day") {
            return (
              <Text accessibilityRole="header" className="px-margin pb-inline pt-inset font-mb text-[13px] leading-[18px] text-muted-foreground">
                {row.title}
              </Text>
            );
          }
          const item = row.notice;
          const goes = Boolean(noticeRoute(item.opens) || item.webUrl);
          const toneName = item.read ? null : noticeTone(item.kind);
          const tone = toneName ? tones[toneName] : null;
          return (
            <View>
              {row.first ? null : <View className="ml-[72px] h-hairline bg-border" />}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${item.read ? "" : "Necitită. "}${item.title}${item.body ? `. ${item.body}` : ""}`}
                onPress={() => open(item)}
                className="min-h-[64px] flex-row gap-item px-margin py-item active:bg-secondary"
              >
                <View
                  className={cn("h-[40px] w-[40px] items-center justify-center rounded-full", item.read ? "bg-secondary" : tone ? "" : "bg-brass/20")}
                  style={tone ? { backgroundColor: tone.circle } : undefined}
                >
                  <SymbolView {...symbolProps(noticeSymbol(item.kind))} size={20} tintColor={item.read ? colors.mutedForeground : tone ? tone.icon : colors.brassText} />
                </View>
                <View className="flex-1">
                  <Text className={cn("text-[17px] leading-[22px]", item.read ? "font-m text-muted-foreground" : "font-mb text-foreground")}>{item.title}</Text>
                  {item.body ? (
                    <Text variant="caption" className="mt-inline text-[15px] leading-[20px]" numberOfLines={3}>
                      {item.body}
                    </Text>
                  ) : null}
                  <Text variant="caption" className="mt-inline">
                    {agoLabel(item.createdAt, now)}
                    {goes && !noticeRoute(item.opens) ? " · se deschide pe site" : ""}
                  </Text>
                </View>
                {item.read ? null : <View accessible={false} className="mt-[7px] h-[10px] w-[10px] rounded-full bg-brass" />}
              </Pressable>
            </View>
          );
        }}
      />
    </View>
  );
}
