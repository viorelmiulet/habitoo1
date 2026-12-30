import * as Crypto from "expo-crypto";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, type FlatListInstance, KeyboardAvoidingView, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminSkeleton, TicketBubble } from "@/components/app/AdminParts";
import { CollabStatus } from "@/components/app/CollabParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { ChoiceSheet } from "@/components/app/PlatformAdminParts";
import { type DecideAsk, DecideModal, PlatformNote } from "@/components/app/PlatformParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { ticketTime } from "@/lib/admin";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { openMedia } from "@/lib/media-open";
import type { OwnerProblem } from "@/lib/owner-listings";
import { type PlatformTicket, REPLY_SEND, REPLY_SENDING, replyKey, replyRefusal } from "@/lib/platform-admin";
import { problemStatus } from "@/lib/problems";
import { resultTone } from "@/lib/results";
import { platformProblem, problemText, useStore } from "@/lib/store";
import { useChrome } from "@/lib/theme";

/**
 * One ticket, for support: the conversation with its pictures, the answer and the change of state. An answer keeps
 * its key while it is retried, so it reaches the user once; a change of state asks first.
 */
export default function PlatformTicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { fetchPlatformTicket, replyPlatformTicket, setPlatformTicketStatus } = useStore();
  const insets = useSafeAreaInsets();
  const chrome = useChrome();
  const toast = useToast();
  const [ticket, setTicket] = useState<PlatformTicket | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [body, setBody] = useState("");
  const [failed, setFailed] = useState<string | null>(null);
  const [sendingReply, setSendingReply] = useState(false);
  const [picking, setPicking] = useState(false);
  const [asking, setAsking] = useState<{ ask: DecideAsk; status: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [already, setAlready] = useState<string | null>(null);
  const replying = useRef(false);
  const changing = useRef(false);
  const key = useRef<{ id: string; body: string; answered: boolean } | null>(null);
  const list = useRef<FlatListInstance>(null);
  const turn = useRef(0);

  const load = useCallback(
    (quiet: boolean) => {
      const mine = ++turn.current;
      if (!quiet) setProblem(null);
      fetchPlatformTicket(id)
        .then((answer) => {
          if (mine !== turn.current) return;
          setTicket(answer);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current || quiet) return;
          setProblem(platformProblem(error, "Tichetul nu a putut fi încărcat", "Tichetul nu mai există"));
        });
    },
    [fetchPlatformTicket, id],
  );
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      load(seen.current);
      seen.current = true;
    }, [load]),
  );

  const send = () => {
    if (!ticket) return;
    const stop = replyRefusal(body, ticket);
    if (stop) {
      setFailed(stop);
      return;
    }
    // One answer at a time: a second tap while the first is on its way sends nothing.
    if (replying.current) return;
    replying.current = true;
    const sent = replyKey(key.current, body, () => Crypto.randomUUID());
    key.current = sent;
    setSendingReply(true);
    setFailed(null);
    turn.current += 1;
    replyPlatformTicket(id, sent.id, sent.body)
      .then((answer) => {
        key.current = { ...sent, answered: true };
        success();
        setTicket(answer.ticket);
        setBody("");
        requestAnimationFrame(() => list.current?.scrollToEnd({ animated: true }));
      })
      .catch((error: unknown) => {
        // A refusal means the CRM answered: the next try is a new answer. Without an answer, the same key is sent again.
        if (problemStatus(error) !== null) key.current = { ...sent, answered: true };
        setFailed(problemText(error, "Răspunsul nu a putut fi trimis. Încearcă din nou."));
      })
      .finally(() => {
        replying.current = false;
        setSendingReply(false);
      });
  };

  const change = () => {
    if (!asking || changing.current) return;
    changing.current = true;
    setBusy(true);
    turn.current += 1;
    setPlatformTicketStatus(id, asking.status)
      .then((result) => {
        setTicket(result.ticket);
        setAlready(result.done ? null : result.message);
        setAsking(null);
        if (result.done) toast.show({ message: result.message });
      })
      .catch((error: unknown) => toast.error(problemText(error, "Starea nu a putut fi schimbată. Încearcă din nou.")))
      .finally(() => {
        changing.current = false;
        setBusy(false);
      });
  };
  const open = (url: string) => void openMedia(url).catch(() => toast.error("Imaginea nu a putut fi deschisă."));

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>Tichet</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load(false)} />
      ) : !ticket ? (
        <View className="px-[20px] pt-[12px]">
          <AdminSkeleton label="Se încarcă tichetul" rows={3} />
        </View>
      ) : (
        <>
          <FlatList
            ref={list}
            data={ticket.messages}
            keyExtractor={(message) => message.id}
            keyboardShouldPersistTaps="handled"
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 }]}
            ListHeaderComponent={
              <View className="gap-[8px] pb-[16px]">
                <View className="flex-row items-start gap-[10px]">
                  <Text accessibilityRole="header" className="min-w-0 flex-1 font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-foreground">
                    {ticket.subject}
                  </Text>
                  <CollabStatus label={ticket.status.label} tone={resultTone(ticket.status.tone)} />
                </View>
                <Text className="font-ms text-[15px] leading-[21px] text-foreground">{ticket.agency}</Text>
                <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">
                  {ticket.category} · {ticket.openedBy} · {ticketTime(ticket.createdAt, new Date())}
                </Text>
                {already ? <PlatformNote tone="warning">{already}</PlatformNote> : null}
                <Button variant="tinted" className="min-h-[48px] self-start px-[18px]" disabled={busy} onPress={() => setPicking(true)}>
                  Schimbă starea
                </Button>
              </View>
            }
            ItemSeparatorComponent={Gap}
            // The bubble puts its own side on the right: here that side is support's, so the flag is turned for the drawing only.
            renderItem={({ item }) => <TicketBubble message={{ ...item, staff: !item.staff }} onOpenImage={open} />}
          />
          <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
            <ToastLift />
            {ticket.canReply ? (
              <>
                <Input
                  value={body}
                  onChangeText={(value) => {
                    setBody(value);
                    setFailed(null);
                  }}
                  editable={!sendingReply}
                  accessibilityLabel="Răspunsul suportului"
                  multiline
                  textAlignVertical="top"
                  maxLength={ticket.replyMax}
                  placeholder="Scrie răspunsul pentru utilizator…"
                  placeholderTextColor={chrome.placeholder}
                  className="max-h-[140px] min-h-[52px] bg-card text-[16px] leading-[22px]"
                />
                {failed ? (
                  <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
                    {failed}
                  </Text>
                ) : null}
                <Button className="min-h-[52px]" disabled={sendingReply} onPress={send}>
                  {sendingReply ? REPLY_SENDING : REPLY_SEND}
                </Button>
              </>
            ) : (
              <Text className="py-[6px] text-center font-m text-[14px] leading-[20px] text-muted-foreground">{ticket.closedNote}</Text>
            )}
          </View>
        </>
      )}
      <ChoiceSheet
        title={picking ? "Alege starea tichetului" : null}
        choices={ticket?.statuses ?? []}
        onPick={(value) => {
          const found = ticket?.statuses.find((s) => s.value === value);
          setPicking(false);
          if (found?.ask) setAsking({ ask: found.ask, status: value });
        }}
        onCancel={() => setPicking(false)}
      />
      <DecideModal ask={asking?.ask ?? null} busy={busy} onConfirm={change} onCancel={() => (busy ? undefined : setAsking(null))} />
    </KeyboardAvoidingView>
  );
}

function Gap() {
  return <View className="h-[14px]" />;
}
