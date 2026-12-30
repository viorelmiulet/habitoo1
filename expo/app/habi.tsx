import { ToastLift } from "@/components/ui/Toast";
import { router, useLocalSearchParams } from "expo-router";
import { TopBar, TopBarButton, TopBarTitle } from "@/components/app/TopBar";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MyHabi } from "@/components/app/Habi";
import { LoadError } from "@/components/app/LoadError";
import { SectionTitle } from "@/components/app/SectionTitle";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Empty } from "@/components/app/Empty";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { answered, approvalAfter, asked, changeLine, HABI_MAX_TEXT, type HabiApproval, habiContext, habiHeaderCompact, type HabiHistory, type HabiMessage, type HabiStart } from "@/lib/habi";
import { dayAndMonth } from "@/lib/calendar-ro";
import { celebrateHabi } from "@/lib/habi-look-store";
import { tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { problemText, useStore } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { space, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { roLabel } from "@/lib/words";

type Params = { propertyId?: string; leadId?: string; contactId?: string; home?: string };

const NO_ANSWER = "Habi nu a putut răspunde. Verifică internetul și încearcă din nou.";

/**
 * Habi – asistentul AI as a conversation, with the site's own rules: it answers from the agent's data and,
 * when it proposes a change, nothing happens until the agent approves it here.
 */
export default function HabiScreen() {
  const params = useLocalSearchParams<Params>();
  const store = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const context = useMemo(() => habiContext(params), [params.propertyId, params.leadId, params.contactId, params.home]); // eslint-disable-line react-hooks/exhaustive-deps
  const { fetchHabi, fetchHabiHistory, fetchHabiConversation, sendHabi, decideHabi } = store;
  const [start, setStart] = useState<HabiStart | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [messages, setMessages] = useState<HabiMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [approval, setApproval] = useState<HabiApproval | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"send" | "decide" | "open" | null>(null);
  const [history, setHistory] = useState<HabiHistory | "loading" | "failed" | null>(null);
  const [keyboard, setKeyboard] = useState(false);
  const [focused, setFocused] = useState(false);

  // The header gives its room to the conversation while the keyboard is up.
  useEffect(() => {
    const shown = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setKeyboard(true));
    const hidden = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKeyboard(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  const compact = habiHeaderCompact({ platform: Platform.OS, keyboard, focused });

  const load = useCallback(() => {
    setFailed(null);
    fetchHabi(context)
      .then(setStart)
      .catch((error: unknown) => setFailed(problemText(error, "Habi nu a putut fi deschis. Verifică internetul și încearcă din nou.")));
  }, [fetchHabi, context]);
  useEffect(load, [load]);

  const send = (raw: string) => {
    const body = raw.trim();
    if (!body || busy) return;
    setBusy("send");
    tick();
    setText("");
    setMessages((before) => asked(before, body));
    sendHabi(context, body, conversationId)
      .then((turn) => {
        setConversationId(turn.conversationId);
        setApproval((current) => approvalAfter(current, turn));
        setMessages((before) => answered(before, turn));
        if (turn.opens === "property_check" && context.propertyId) router.push({ pathname: "/property-check", params: { id: context.propertyId } });
      })
      .catch((error: unknown) => setMessages((before) => answered(before, { entries: [], error: problemText(error, NO_ANSWER) })))
      .finally(() => setBusy(null));
  };

  const decide = (approved: boolean) => {
    if (!approval || busy) return;
    setBusy("decide");
    decideHabi(approval, approved)
      .then((result) => {
        setMessages((before) => answered(before, result));
        // A refused decision leaves the proposal on screen, to be tried again.
        if (!result.error || result.entries.length > 0) setApproval(result.approval);
        // An approved action that went through: Habi is glad once.
        if (approved && !result.error) celebrateHabi();
      })
      .catch((error: unknown) => setMessages((before) => answered(before, { entries: [], error: problemText(error, "Decizia nu a putut fi trimisă. Verifică internetul și încearcă din nou.") })))
      .finally(() => setBusy(null));
  };

  const openHistory = useCallback(() => {
    setHistory("loading");
    fetchHabiHistory()
      .then(setHistory)
      .catch(() => setHistory("failed"));
  }, [fetchHabiHistory]);

  const openConversation = (id: string) => {
    if (busy) return;
    setBusy("open");
    fetchHabiConversation(id)
      .then((rows) => {
        setMessages(rows.map((row) => ({ ...row, warnings: [], note: null, copyable: false, failed: false })));
        setConversationId(id);
        setHistory(null);
      })
      .catch(() => setHistory("failed"))
      .finally(() => setBusy(null));
  };

  const fresh = () => {
    setMessages([]);
    setConversationId(null);
    setHistory(null);
  };

  // Newest at the bottom: the list is drawn upside down, so it stays on the last answer.
  const shown = useMemo(() => [...messages].reverse(), [messages]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar icon="habi" title="Habi – asistentul AI" compact={compact}>
        <TopBarTitle>Habi – asistentul AI</TopBarTitle>
        {start?.enabled ? (
          history ? (
            <TopBarButton icon="chat" label="Înapoi la conversație" onPress={() => setHistory(null)} />
          ) : (
            <View className="flex-row gap-[8px]">
              <TopBarButton icon="clock" label="Istoric" onPress={openHistory} />
              <TopBarButton icon="plus" label="Conversație nouă" onPress={fresh} />
            </View>
          )
        ) : null}
      </TopBar>
      {failed ? (
        <LoadError message={failed} onRetry={load} />
      ) : !start ? (
        <SkeletonRows className="mt-inset" count={4} />
      ) : !start.enabled ? (
        <Empty title="Habi nu este pornit" description={start.message ?? "Administratorul agenției îl poate porni de pe site."} action={{ label: "Înapoi", onPress: () => router.back() }} />
      ) : history ? (
        history === "loading" ? (
          <SkeletonRows className="mt-inset" count={5} />
        ) : history === "failed" ? (
          <LoadError message="Istoricul nu a putut fi încărcat. Verifică internetul și încearcă din nou." onRetry={openHistory} />
        ) : (
          <FlatList
            data={history.conversations}
            keyExtractor={(row) => row.id}
            contentContainerStyle={[readable, { flexGrow: 1, padding: space.margin, paddingBottom: insets.bottom + space.group }]}
            ListHeaderComponent={
              history.waiting.length > 0 ? (
                <View>
                  <SectionTitle>Așteaptă aprobarea ta</SectionTitle>
                  <View className="mb-group overflow-hidden rounded-card bg-card">
                    {history.waiting.map((item, i) => (
                      <View key={item.runId}>
                        {i > 0 ? <View className="ml-inset h-hairline bg-border" /> : null}
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`${item.title}. Deschide propunerea`}
                          className="min-h-[52px] justify-center px-inset py-stack active:bg-secondary"
                          onPress={() => {
                            setApproval(item);
                            setHistory(null);
                          }}
                        >
                          <Text className="font-ms">{item.title}</Text>
                          {item.entity ? <Text variant="caption">{item.entity}</Text> : null}
                        </Pressable>
                      </View>
                    ))}
                  </View>
                  {history.conversations.length > 0 ? <SectionTitle>Conversații</SectionTitle> : null}
                </View>
              ) : undefined
            }
            ListEmptyComponent={history.waiting.length === 0 ? <Empty title="Nicio conversație încă" description="Conversațiile tale cu Habi apar aici." action={{ label: "Scrie-i lui Habi", onPress: () => setHistory(null) }} /> : undefined}
            ItemSeparatorComponent={Separator}
            renderItem={({ item }) => (
              <Pressable accessibilityRole="button" accessibilityLabel={`Deschide conversația ${item.title}`} disabled={busy === "open"} className="min-h-[52px] justify-center bg-card px-inset py-stack active:bg-secondary" onPress={() => openConversation(item.id)}>
                <Text className="font-ms" numberOfLines={2}>
                  {item.title}
                </Text>
                <Text variant="caption">{dayAndMonth(new Date(item.updatedAt))}</Text>
              </Pressable>
            )}
          />
        )
      ) : (
        <>
          <FlatList
            data={shown}
            inverted={shown.length > 0}
            keyExtractor={(m) => m.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: space.margin, paddingVertical: space.item, gap: space.stack }]}
            ListHeaderComponent={
              busy === "send" ? (
                <View accessible accessibilityLabel="Habi scrie" className="flex-row items-center gap-[8px]">
                  <MyHabi state="think" width={48} />
                  <View className="h-[44px] w-[96px] rounded-card bg-muted" />
                </View>
              ) : undefined
            }
            ListEmptyComponent={
              <View className="flex-1 justify-end gap-item">
                <View className="items-center">
                  <MyHabi full state="hi" width={96} />
                </View>
                <Text variant="caption" className="text-[15px] leading-[20px]">
                  Întreabă despre lead-urile, clienții și proprietățile tale. Când propune o schimbare, nu se întâmplă nimic până nu o aprobi.
                </Text>
                {start.suggestions.map((item) => (
                  <Button key={item.label} variant="tinted" className="min-h-[48px]" disabled={busy !== null} onPress={() => send(item.message)}>
                    {roLabel(item.label)}
                  </Button>
                ))}
              </View>
            }
            renderItem={({ item }) => <Bubble message={item} />}
          />
          <View className="bg-card px-margin pt-stack" style={{ paddingBottom: insets.bottom + space.stack }}><ToastLift />
            <View style={readable}>
              {approval ? (
                <View className="mb-stack gap-stack rounded-card bg-background p-inset" accessibilityLabel={`${approval.badge}: ${approval.title}`}>
                  <Text variant="caption" className="font-ms">
                    {approval.badge}
                  </Text>
                  <Text className="font-mb">{approval.title}</Text>
                  {approval.entity ? <Text className="font-m text-[15px] leading-[20px]">{approval.entity}</Text> : null}
                  {approval.changes.map((change) => (
                    <Text key={change.label} className="font-m text-[15px] leading-[20px]">
                      {changeLine(change)}
                    </Text>
                  ))}
                  {[approval.assignee ? `Responsabil: ${approval.assignee}` : null, approval.dueAt ? `Termen: ${approval.dueAt}` : null, approval.precondition, approval.reason, ...approval.warnings].flatMap((row) =>
                    row ? (
                      <Text key={row} variant="caption" className="text-[15px] leading-[20px]">
                        {row}
                      </Text>
                    ) : (
                      []
                    ),
                  )}
                  <View className="flex-row gap-stack">
                    <Button variant="ghost" className="min-h-[48px] flex-1" disabled={busy !== null} onPress={() => decide(false)}>
                      Respinge
                    </Button>
                    <Button className="min-h-[48px] flex-1" disabled={busy !== null} onPress={() => decide(true)}>
                      {busy === "decide" ? "Se trimite…" : "Aprobă"}
                    </Button>
                  </View>
                </View>
              ) : null}
              <View className="flex-row items-end gap-stack">
                <Input
                  value={text}
                  onChangeText={setText}
                  multiline
                  maxLength={HABI_MAX_TEXT}
                  placeholder="Scrie-i lui Habi…"
                  placeholderTextColor={colors.mutedForeground}
                  accessibilityLabel="Mesaj pentru Habi"
                  onFocus={() => setFocused(true)}
                  onBlur={() => setFocused(false)}
                  className="max-h-[132px] flex-1"
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={busy === "send" ? "Habi scrie" : "Trimite"}
                  accessibilityState={{ disabled: !text.trim() || busy !== null }}
                  disabled={!text.trim() || busy !== null}
                  onPress={() => send(text)}
                  className={cn("h-[48px] w-[48px] items-center justify-center rounded-full bg-primary active:opacity-80", (!text.trim() || busy !== null) && "opacity-40")}
                >
                  <SymbolView {...symbolProps("paperplane.fill")} size={20} tintColor={colors.primaryForeground} />
                </Pressable>
              </View>
            </View>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}

function Separator() {
  return <View className="h-hairline bg-border" />;
}

function Bubble({ message }: { message: HabiMessage }) {
  return (
    <View className={cn("flex-row", message.mine ? "justify-end" : "justify-start")}>
      <View accessible={!message.copyable} accessibilityLabel={`${message.mine ? "Tu" : "Habi"}: ${message.content}`} className={cn("max-w-[88%] rounded-card px-item py-stack", message.mine ? "bg-brass/20" : "bg-card")}>
        <Text accessibilityRole={message.failed ? "alert" : undefined} selectable className={cn("font-m text-[17px] leading-[24px]", message.failed && "text-destructive")}>
          {message.content}
        </Text>
        {message.warnings.map((warning) => (
          <Text key={warning} variant="caption" className="mt-inline">
            {warning}
          </Text>
        ))}
        {message.note ? (
          <Text variant="caption" className="mt-inline">
            {message.note}
          </Text>
        ) : null}
        {message.copyable ? (
          <Button variant="tinted" className="mt-stack min-h-[44px]" onPress={() => void Share.share({ message: message.content }).catch(() => undefined)}>
            Distribuie textul
          </Button>
        ) : null}
      </View>
    </View>
  );
}
