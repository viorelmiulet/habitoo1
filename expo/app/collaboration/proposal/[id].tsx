import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices } from "@/components/app/Choices";
import { Icon } from "@/components/app/Icon";
import { AnchoredMenu } from "@/components/native/AnchoredMenu";
import { CollabStatus, CommissionBadge } from "@/components/app/CollabParts";
import { SectionName } from "@/components/app/OwnerListingParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { SkeletonBlock } from "@/components/app/Skeleton";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { useNow } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { COLLAB_MESSAGE_MAX, collabCanWrite, collabMenu, collabMessageToSend, collabPrice, type CollabThread, collabTime, proposalAgency, proposalClient } from "@/lib/collaboration";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { collabLoadProblem, ownerActionProblem, useStore } from "@/lib/store";
import { useChrome, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** One proposal: the listing and the client, its status (either agency can change it, as on the site) and the messages. */
export default function CollaborationProposalScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const chrome = useChrome();
  const now = useNow("minute");
  const { fetchCollabThread } = store;
  const [thread, setThread] = useState<CollabThread | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [changing, setChanging] = useState(false);
  const lock = useRef(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // IP3: Raportează and, for the agency's administrator, Blochează / Deblochează agenția. None with an older server.
  const menu = collabMenu(thread);

  const load = useCallback(
    (mode: "first" | "refresh") => {
      if (mode === "refresh") setRefreshing(true);
      else setProblem(null);
      fetchCollabThread(id)
        .then((next) => {
          setProblem(null);
          setThread(next);
        })
        .catch((error: unknown) => {
          if (mode === "refresh") toast.error(ownerActionProblem(error, "Discuția nu a putut fi reîmprospătată."));
          else setProblem(collabLoadProblem(error, "proposal"));
        })
        .finally(() => setRefreshing(false));
    },
    [fetchCollabThread, id, toast],
  );
  // Read again each time the screen comes to the front: the other agency may have answered meanwhile.
  useFocusEffect(
    useCallback(() => {
      load("first");
    }, [load]),
  );

  const text = collabMessageToSend(body);
  const send = () => {
    if (!text || lock.current) return;
    lock.current = true;
    setSending(true);
    store
      .sendCollabMessage(id, text)
      .then((next) => {
        setBody("");
        setThread(next);
      })
      .catch((error: unknown) => toast.error(ownerActionProblem(error, "Mesajul nu a putut fi trimis. Încearcă din nou.")))
      .finally(() => {
        lock.current = false;
        setSending(false);
      });
  };

  const changeStatus = (status: CollabThread["status"]) => {
    if (!thread || changing || status === thread.status) return;
    setChanging(true);
    store
      .setCollabStatus(id, status)
      .then((next) => {
        success();
        setThread(next);
      })
      .catch((error: unknown) => toast.error(ownerActionProblem(error, "Starea nu a putut fi schimbată. Încearcă din nou.")))
      .finally(() => setChanging(false));
  };

  const header = thread ? (
    <View className="gap-[16px] pb-[14px]">
      <View className="gap-[6px]">
        <CollabStatus label={thread.statusLabel} tone={thread.statusTone} />
        <Text accessibilityRole="header" className="font-mx tracking-[-0.55px] text-[22px] leading-[28px] text-foreground">
          {thread.propertyTitle}
        </Text>
        <Text className="font-m text-[15px] leading-[21px] text-muted-foreground">{[collabPrice(thread.propertyPrice, thread.propertyCurrency), thread.propertyCity].filter(Boolean).join(", ")}</Text>
      </View>
      <View className="gap-[6px] rounded-[20px] bg-card p-[16px]">
        <Text className="font-mb text-[16px] leading-[22px] text-foreground">{proposalClient(thread)}</Text>
        <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">
          {thread.direction === "incoming" ? "Propus de " : "Anunțul agenției "}
          {proposalAgency(thread)}
        </Text>
        <CommissionBadge percent={thread.commissionPercent} />
        {thread.message ? (
          <Text selectable className="pt-[4px] font-m text-[15px] leading-[21px] text-foreground">
            {thread.message}
          </Text>
        ) : null}
      </View>
      {thread.canChangeStatus && thread.statuses.length > 0 ? (
        <View className="gap-[8px]" style={changing ? { opacity: 0.6 } : undefined}>
          <SectionName>Starea colaborării</SectionName>
          <Choices label="Starea colaborării" options={thread.statuses} value={thread.status} onChange={changeStatus} />
        </View>
      ) : null}
      <SectionName>{thread.messages.length > 0 ? `Mesaje (${thread.messages.length})` : "Mesaje"}</SectionName>
    </View>
  ) : undefined;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar flush={menu.length > 0}>
        <TopBarTitle>Propunere</TopBarTitle>
        {menu.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Mai multe opțiuni"
            accessibilityState={{ expanded: menuOpen }}
            onPress={() => setMenuOpen(true)}
            className="h-[44px] w-[44px] items-center justify-center rounded-full active:opacity-60"
          >
            <Icon name="more" size={22} color={colors.mutedForeground} weight={2.2} />
            <AnchoredMenu
              open={menuOpen}
              onClose={() => setMenuOpen(false)}
              items={menu.map((item) => ({
                label: item.label,
                destructive: item.destructive,
                // IP5: a locked row (blocking, for an agent) only says who can do it.
                onPress: () => (item.locked ? toast.show({ message: item.locked }) : router.push({ pathname: "/collaboration/moderation", params: { id, mode: item.mode } })),
              }))}
            />
          </Pressable>
        ) : null}
      </TopBar>
      {problem && !thread ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first")} />
      ) : !thread ? (
        <View accessibilityLabel="Se încarcă propunerea" className="gap-[16px] px-[20px] pt-[12px]">
          <SkeletonBlock className="h-[28px] w-4/5 rounded-full" />
          <SkeletonBlock className="h-[120px] rounded-[20px]" />
          <SkeletonBlock className="h-[96px] rounded-[20px]" />
        </View>
      ) : (
        <>
          <FlatList
            data={thread.messages}
            keyExtractor={(message) => message.id}
            keyboardShouldPersistTaps="handled"
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16 }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
            ListHeaderComponent={header}
            ItemSeparatorComponent={MessageGap}
            ListEmptyComponent={<Text className="font-m text-[15px] leading-[21px] text-muted-foreground">Niciun mesaj încă. Scrie primul mesaj ca să stabiliți detaliile, de exemplu o vizionare.</Text>}
            renderItem={({ item }) => (
              <View className={item.mine ? "items-end" : "items-start"}>
                <Text className="font-m dark:font-ms text-[12px] leading-[16px] text-muted-foreground">
                  {item.mine ? "Tu" : (item.senderName ?? "Utilizator")} · {item.agencyName} · {collabTime(item.createdAt, now)}
                </Text>
                <View className={cn("mt-[4px] max-w-[85%] rounded-[16px] px-[14px] py-[10px]", item.mine ? "bg-bubble" : "bg-card")}>
                  <Text selectable className={cn("font-m text-[15px] leading-[21px]", item.mine ? "text-bubble-foreground" : "text-foreground")}>
                    {item.body}
                  </Text>
                </View>
              </View>
            )}
          />
          {!collabCanWrite(thread) ? (
            <View accessibilityRole="summary" className="border-t border-border bg-background px-[20px] pt-[12px]" style={{ paddingBottom: insets.bottom + 12 }}>
              <ToastLift />
              <Text className="font-m text-[15px] leading-[21px] text-foreground">{thread.moderation?.notice ?? "Colaborarea cu această agenție este oprită."}</Text>
            </View>
          ) : (
          <View className="flex-row items-end gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 10 }}>
            <ToastLift />
            <Input
              value={body}
              onChangeText={setBody}
              multiline
              maxLength={COLLAB_MESSAGE_MAX}
              placeholder="Scrie un mesaj agenției partenere…"
              placeholderTextColor={chrome.placeholder}
              accessibilityLabel="Mesaj nou"
              className="max-h-[120px] min-h-[48px] flex-1 bg-card text-[15px] leading-[21px]"
            />
            <Button className="min-h-[48px] px-[16px]" disabled={!text || sending} accessibilityState={{ disabled: !text || sending }} style={!text || sending ? { opacity: 0.5 } : undefined} onPress={send}>
              {sending ? "Se trimite…" : "Trimite"}
            </Button>
          </View>
          )}
        </>
      )}
    </KeyboardAvoidingView>
  );
}

function MessageGap() {
  return <View className="h-[12px]" />;
}
