import { router, Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LoadError } from "@/components/app/LoadError";
import { SkeletonRows } from "@/components/app/Skeleton";
import { EmptyState, HeaderActions, useNow } from "@/components/native";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { tick } from "@/lib/haptics";
import { messageTime, sentLabel, type Thread, type ThreadMessage, threadTarget } from "@/lib/inbox";
import { readable } from "@/lib/layout";
import { problemText, useStore } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { space, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

const REFRESH_MS = 10_000;
const MAX_TEXT = 4096;

type Params = { phone?: string; contactId?: string; leadId?: string; name?: string; waName?: string; openContact?: string; openLead?: string; text?: string };

/** One WhatsApp conversation. A prepared text only fills the field: nothing leaves until the agent presses Send. */
export default function WhatsappThreadScreen() {
  const params = useLocalSearchParams<Params>();
  const store = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const now = useNow("minute");
  const target = useMemo(() => threadTarget({ ...(params.contactId ? { contactId: params.contactId } : {}), ...(params.leadId ? { leadId: params.leadId } : {}), ...(params.phone ? { phone: params.phone } : {}) }), [params.contactId, params.leadId, params.phone]);
  const [thread, setThread] = useState<Thread | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [text, setText] = useState(() => (params.text ?? "").slice(0, MAX_TEXT));
  const [sending, setSending] = useState(false);
  const loaded = useRef(false);
  const { fetchWhatsappThread, markWhatsappRead, sendWhatsapp } = store;

  const load = useCallback(() => {
    if (!target) return;
    fetchWhatsappThread(target)
      .then((next) => {
        loaded.current = true;
        setFailed(null);
        setThread(next);
      })
      .catch((error: unknown) => {
        if (!loaded.current) setFailed(problemText(error, "Conversația nu a putut fi încărcată. Verifică internetul și încearcă din nou."));
      });
  }, [fetchWhatsappThread, target]);

  useFocusEffect(
    useCallback(() => {
      load();
      const timer = setInterval(load, REFRESH_MS);
      return () => clearInterval(timer);
    }, [load]),
  );

  // Opening the conversation marks what the client wrote as read, as on the site.
  const unread = thread?.unread ?? 0;
  useEffect(() => {
    if (unread > 0 && target) markWhatsappRead(target).catch(() => undefined);
  }, [unread, target, markWhatsappRead]);

  const send = () => {
    const body = text.trim();
    if (!body || !target || !thread?.canWrite || sending) return;
    setSending(true);
    tick();
    sendWhatsapp(target, body)
      .then((next) => {
        setThread(next);
        setText("");
      })
      // What the agent typed stays in the field when the send fails.
      .catch((error: unknown) => toast.show({ message: problemText(error, "Mesajul nu a putut fi trimis. Verifică internetul și încearcă din nou.") }))
      .finally(() => setSending(false));
  };

  const title = params.name || thread?.phone || params.phone || "WhatsApp";
  const number = thread?.phone ?? params.phone ?? null;
  const unknown = Boolean(params.phone) && !params.openContact && !params.openLead;
  const actions = params.openContact
    ? [{ label: "Fișa contactului", icon: "person" as const, android: "person" as const, onPress: () => router.push(`/contact/${params.openContact}`) }]
    : params.openLead
      ? [{ label: "Fișa lead-ului", icon: "person" as const, android: "person" as const, onPress: () => router.push(`/lead/${params.openLead}`) }]
      : unknown
        ? [
            {
              label: "Adaugă",
              icon: "person.badge.plus" as const,
              android: "person_add" as const,
              menu: [
                { label: "Creează contact", onPress: () => router.push({ pathname: "/contact-form", params: { phone: params.phone ?? "", ...(params.waName ? { name: params.waName } : {}) } }) },
                { label: "Creează lead", onPress: () => router.push({ pathname: "/new-lead", params: { phone: params.phone ?? "", ...(params.waName ? { name: params.waName } : {}) } }) },
              ],
            },
          ]
        : [];

  // Newest at the bottom: the list is drawn upside down, so it opens on the last message.
  const messages = useMemo(() => [...(thread?.messages ?? [])].reverse(), [thread]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={Platform.OS === "ios" ? 96 : 0} className="bg-background">
      <Stack.Screen options={{ title }} />
      <HeaderActions actions={actions} />
      {!target ? (
        <EmptyState title="Conversația nu mai este aici" action={{ label: "Înapoi", onPress: () => router.back() }} />
      ) : failed ? (
        <LoadError message={failed} onRetry={load} />
      ) : !thread ? (
        <SkeletonRows className="mt-inset" count={5} />
      ) : (
        <>
          <FlatList
            data={messages}
            inverted={messages.length > 0}
            keyExtractor={(m) => m.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: space.margin, paddingVertical: space.item, gap: space.stack }]}
            ListEmptyComponent={<EmptyState title="Niciun mesaj WhatsApp" description={thread.canWrite ? "Scrie primul mesaj mai jos. Pleacă de pe numărul tău." : "Mesajele cu acest client apar aici."} />}
            renderItem={({ item }) => <Bubble message={item} viaQr={thread.viaQr} now={now} />}
          />
          <View className="bg-card px-margin pt-stack" style={{ paddingBottom: insets.bottom + space.stack }}>
            <View style={readable}>
              {thread.notice ? (
                <Text variant="caption" className="pb-stack text-[15px] leading-[20px]">
                  {thread.notice}
                </Text>
              ) : null}
              {thread.canWrite ? (
                <>
                  <View className="flex-row items-end gap-stack">
                    <Input
                      value={text}
                      onChangeText={setText}
                      multiline
                      maxLength={MAX_TEXT}
                      editable={!sending}
                      placeholder="Scrie un mesaj…"
                      placeholderTextColor={colors.mutedForeground}
                      accessibilityLabel="Mesaj WhatsApp"
                      className="max-h-[132px] flex-1"
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={sending ? "Se trimite" : "Trimite"}
                      accessibilityState={{ disabled: !text.trim() || sending }}
                      disabled={!text.trim() || sending}
                      onPress={send}
                      className={cn("h-[48px] w-[48px] items-center justify-center rounded-full bg-primary active:opacity-80", (!text.trim() || sending) && "opacity-40")}
                    >
                      <SymbolView {...symbolProps("paperplane.fill")} size={20} tintColor={colors.primaryForeground} />
                    </Pressable>
                  </View>
                  {number ? (
                    <Text variant="caption" className="pt-inline">
                      {sending ? "Se trimite…" : `Către ${number}`}
                    </Text>
                  ) : null}
                </>
              ) : null}
            </View>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}

function Bubble({ message, viaQr, now }: { message: ThreadMessage; viaQr: boolean; now: Date }) {
  const failed = message.status === "failed";
  const details = [message.fromPhone ? "de pe telefon" : null, messageTime(message.at, now), message.mine ? sentLabel(message.status, viaQr) : null].filter(Boolean).join(" · ");
  return (
    <View className={cn("flex-row", message.mine ? "justify-end" : "justify-start")}>
      <View accessible accessibilityLabel={`${message.mine ? "Tu" : "Clientul"}: ${message.text}. ${details}${message.error ? `. ${message.error}` : ""}`} className={cn("max-w-[85%] rounded-card px-item py-stack", message.mine ? "bg-brass/20" : "bg-card")}>
        {message.template ? <Text variant="caption">Șablon · {message.template}</Text> : null}
        <Text className="font-m text-[17px] leading-[22px]">{message.text}</Text>
        <Text variant="caption" className={cn("mt-inline text-right", failed && "text-destructive")}>
          {details}
        </Text>
        {message.error ? (
          <Text variant="caption" className="mt-inline text-destructive">
            {message.error}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
