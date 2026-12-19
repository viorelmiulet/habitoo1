import { router, Stack, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/app/Avatar";
import { LoadError } from "@/components/app/LoadError";
import { SkeletonRows } from "@/components/app/Skeleton";
import { EmptyState, useNow } from "@/components/native";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { type Conversation, findConversations, inboxTime, sentLabel, type WhatsappInbox } from "@/lib/inbox";
import { readable } from "@/lib/layout";
import { problemText, useStore } from "@/lib/store";
import { space, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** As on the site: the list reads again every ten seconds while it is on screen. */
const REFRESH_MS = 10_000;

/** The agent's own WhatsApp conversations, known clients and unknown numbers alike. */
export default function WhatsappScreen() {
  const store = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const now = useNow("minute");
  const [inbox, setInbox] = useState<WhatsappInbox | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const loaded = useRef(false);
  const { fetchWhatsappInbox } = store;

  const load = useCallback(() => {
    fetchWhatsappInbox()
      .then((next) => {
        loaded.current = true;
        setFailed(null);
        setInbox(next);
      })
      .catch((error: unknown) => {
        // A refresh that fails keeps the list already on screen.
        if (!loaded.current) setFailed(problemText(error, "Conversațiile WhatsApp nu au putut fi încărcate. Verifică internetul și încearcă din nou."));
      });
  }, [fetchWhatsappInbox]);

  useFocusEffect(
    useCallback(() => {
      load();
      const timer = setInterval(load, REFRESH_MS);
      return () => clearInterval(timer);
    }, [load]),
  );

  const open = (c: Conversation) =>
    router.push({
      pathname: "/whatsapp/thread",
      params: { phone: c.phone, name: c.name, ...(c.contactId ? { openContact: c.contactId } : {}), ...(c.leadId ? { openLead: c.leadId } : {}), ...(c.waName ? { waName: c.waName } : {}) },
    });

  const all = inbox?.conversations ?? [];
  const list = findConversations(all, query);

  const header = inbox ? (
    <View className="gap-item px-margin pb-stack">
      {!inbox.connected ? (
        <View className="rounded-card bg-card p-inset">
          <Text className="font-mb">WhatsApp nu este conectat</Text>
          <Text variant="caption" className="mt-inline text-[15px] leading-[20px]">
            {all.length > 0
              ? "Poți citi conversațiile vechi, dar nu poți trimite mesaje până reconectezi numărul din pagina WhatsApp de pe site."
              : "Conectează-ți numărul din pagina WhatsApp de pe site, cu cod QR. Apoi mesajele clienților apar aici."}
          </Text>
        </View>
      ) : null}
      {all.length > 0 ? <Input value={query} onChangeText={setQuery} placeholder="Caută după nume sau număr" placeholderTextColor={colors.mutedForeground} accessibilityLabel="Caută după nume sau număr" autoCorrect={false} returnKeyType="search" /> : null}
    </View>
  ) : undefined;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <Stack.Screen options={{ title: "WhatsApp" }} />
      {failed ? (
        <LoadError message={failed} onRetry={load} />
      ) : !inbox ? (
        <SkeletonRows className="mt-inset" count={6} />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(c) => c.phone}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[readable, { flexGrow: 1, paddingTop: space.stack, paddingBottom: insets.bottom + space.group }]}
          ListHeaderComponent={header}
          ListEmptyComponent={
            all.length > 0 ? (
              <EmptyState title="Nicio conversație găsită" description="Încearcă alt nume sau alt număr." />
            ) : inbox.connected ? (
              <EmptyState title="Nicio conversație WhatsApp" description="Mesajele primite pe numărul tău apar aici. Poți scrie primul din fișa unui contact sau a unui lead." />
            ) : undefined
          }
          renderItem={({ item, index }) => (
            <View>
              {index > 0 ? <View className="ml-[76px] h-hairline bg-border" /> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${item.name}${item.unread > 0 ? `, ${item.unread === 1 ? "un mesaj necitit" : `${item.unread} mesaje necitite`}` : ""}. ${item.lastMine ? "Tu: " : ""}${item.lastText}`}
                onPress={() => open(item)}
                className="min-h-[68px] flex-row items-center gap-item px-margin py-stack active:bg-secondary"
              >
                <Avatar name={item.name.replace(/[^\p{L}\s]/gu, "").trim() || "#"} size={44} />
                <View className="flex-1">
                  <View className="flex-row items-baseline gap-stack">
                    <Text className={cn("flex-1 text-[17px] leading-[22px]", item.unread > 0 ? "font-mb" : "font-ms")} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text variant="caption">{inboxTime(item.lastAt, now)}</Text>
                  </View>
                  <View className="flex-row items-center gap-stack">
                    <Text className={cn("flex-1 font-m text-[15px] leading-[20px]", item.unread > 0 ? "text-foreground" : "text-muted-foreground")} numberOfLines={1}>
                      {item.lastMine ? "Tu: " : ""}
                      {item.lastText}
                    </Text>
                    {item.lastMine && (item.lastStatus === "failed" || item.lastStatus === "pending") ? (
                      <Text variant="caption" className={item.lastStatus === "failed" ? "text-destructive" : undefined}>
                        {sentLabel(item.lastStatus, inbox.viaQr)}
                      </Text>
                    ) : null}
                    {item.unread > 0 ? <View accessible={false} className="h-[10px] w-[10px] rounded-full bg-brass" /> : null}
                  </View>
                </View>
              </Pressable>
            </View>
          )}
        />
      )}
    </KeyboardAvoidingView>
  );
}
