import { type Href, router, Stack } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Linking, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LoadError } from "@/components/app/LoadError";
import { SkeletonRows } from "@/components/app/Skeleton";
import { EmptyState, HeaderActions, useNow } from "@/components/native";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { type Notice, noticeRoute, noticeSymbol } from "@/lib/inbox";
import { readable } from "@/lib/layout";
import { agoLabel } from "@/lib/schedule";
import { problemText, useStore } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { space, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** The agent's notifications, the same ones as on the site. Opening one marks it read. */
export default function NotificationsScreen() {
  const store = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const now = useNow("minute");
  const [items, setItems] = useState<Notice[] | null>(null);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const { fetchNotifications, markNotificationsRead } = store;

  const load = useCallback(() => {
    setFailed(null);
    fetchNotifications(0)
      .then((page) => {
        setItems(page.notifications);
        setMore(page.hasMore);
      })
      .catch((error: unknown) => setFailed(problemText(error, "Notificările nu au putut fi încărcate. Verifică internetul și încearcă din nou.")));
  }, [fetchNotifications]);

  useEffect(load, [load]);

  const loadMore = () => {
    if (!items || !more || loadingMore) return;
    setLoadingMore(true);
    fetchNotifications(items.length)
      .then((page) => {
        setItems((before) => [...(before ?? []), ...page.notifications.filter((n) => !(before ?? []).some((b) => b.id === n.id))]);
        setMore(page.hasMore);
      })
      .catch(() => undefined)
      .finally(() => setLoadingMore(false));
  };

  const markRead = (ids: string[] | undefined) => {
    const before = items;
    // Shown as read at once; put back if the CRM refuses.
    setItems((list) => (list ?? []).map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n)));
    markNotificationsRead(ids).catch((error: unknown) => {
      setItems(before);
      toast.show({ message: problemText(error, "Notificarea nu a putut fi marcată ca citită") });
    });
  };

  const open = (notice: Notice) => {
    if (!notice.read) markRead([notice.id]);
    const route = noticeRoute(notice.opens);
    if (route) router.push(route as Href);
    else if (notice.webUrl) Linking.openURL(notice.webUrl).catch(() => toast.show({ message: "Pagina nu a putut fi deschisă" }));
  };

  const unread = (items ?? []).filter((n) => !n.read).length;

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: "Notificări" }} />
      {unread > 0 ? <HeaderActions actions={[{ label: "Marchează toate ca citite", icon: "checkmark.circle", android: "done_all", onPress: () => markRead(undefined) }]} /> : <HeaderActions actions={[]} />}
      {failed ? (
        <LoadError message={failed} onRetry={load} />
      ) : !items ? (
        <SkeletonRows className="mt-inset" count={6} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(n) => n.id}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[readable, { flexGrow: 1, paddingTop: space.stack, paddingBottom: insets.bottom + space.group }]}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={<EmptyState title="Nicio notificare" description="Ești la zi cu tot. Lead-urile noi, potrivirile și veștile de pe portaluri apar aici." />}
          ListFooterComponent={loadingMore ? <ActivityIndicator className="my-inset" color={colors.mutedForeground} /> : undefined}
          renderItem={({ item, index }) => {
            const goes = Boolean(noticeRoute(item.opens) || item.webUrl);
            return (
              <View>
                {index > 0 ? <View className="ml-[72px] h-hairline bg-border" /> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.read ? "" : "Necitită. "}${item.title}${item.body ? `. ${item.body}` : ""}`}
                  onPress={() => open(item)}
                  className="min-h-[64px] flex-row gap-item px-margin py-item active:bg-secondary"
                >
                  <View className={cn("h-[40px] w-[40px] items-center justify-center rounded-full", item.read ? "bg-secondary" : "bg-brass/20")}>
                    <SymbolView {...symbolProps(noticeSymbol(item.kind))} size={20} tintColor={item.read ? colors.mutedForeground : colors.brassText} />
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
      )}
    </View>
  );
}
