import * as Crypto from "expo-crypto";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, type FlatListInstance, KeyboardAvoidingView, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminSkeleton, TicketBubble, TicketImages } from "@/components/app/AdminParts";
import { CollabStatus } from "@/components/app/CollabParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { type AdminRequest, adminRequest, answeredAdminRequest, replyPayload, replyProblem, sendLock, TICKET_REPLY_SEND, TICKET_SENDING, TICKET_UPLOADING, type Ticket, type TicketImage, ticketTime } from "@/lib/admin";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { openMedia } from "@/lib/media-open";
import type { OwnerProblem } from "@/lib/owner-listings";
import { problemStatus } from "@/lib/problems";
import { resultTone } from "@/lib/results";
import { adminActionProblem, adminLoadProblem, useStore } from "@/lib/store";
import { useChrome } from "@/lib/theme";

/** One ticket: its state, the discussion with support and, while it is open, the reply with optional pictures. */
export default function TicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { fetchTicket, replyTicket } = useStore();
  const insets = useSafeAreaInsets();
  const chrome = useChrome();
  const toast = useToast();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [body, setBody] = useState("");
  const [images, setImages] = useState<TicketImage[]>([]);
  const [attach, setAttach] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [stage, setStage] = useState<"upload" | "send" | null>(null);
  const lock = useRef(sendLock()).current;
  const request = useRef<AdminRequest | null>(null);
  const list = useRef<FlatListInstance>(null);

  const load = useCallback(
    (quiet: boolean) => {
      if (!quiet) setProblem(null);
      fetchTicket(id)
        .then((answer) => {
          setTicket(answer);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (!quiet) setProblem(adminLoadProblem(error, "ticket"));
        });
    },
    [id, fetchTicket],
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
    const stop = replyProblem(body, images, ticket.limits);
    if (stop) {
      setFailed(stop);
      return;
    }
    if (!lock.take()) return;
    const sent = adminRequest(request.current, replyPayload(id, body, images), () => Crypto.randomUUID());
    request.current = sent;
    setStage(images.length > 0 ? "upload" : "send");
    setFailed(null);
    replyTicket({ id, requestId: sent.id, body: body.trim() }, images, ticket.limits, setStage)
      .then((answer) => {
        request.current = answeredAdminRequest(sent);
        success();
        setTicket(answer.ticket);
        setBody("");
        setImages([]);
        setAttach(false);
        toast.show({ message: answer.message });
        requestAnimationFrame(() => list.current?.scrollToEnd({ animated: true }));
      })
      .catch((error: unknown) => {
        if (problemStatus(error) !== null && problemStatus(error) !== 422) request.current = answeredAdminRequest(sent);
        setFailed(adminActionProblem(error, "Mesajul nu a putut fi trimis. Încearcă din nou."));
      })
      .finally(() => {
        lock.free();
        setStage(null);
      });
  };
  const sending = stage !== null;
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
              <View className="gap-[6px] pb-[16px]">
                <View className="flex-row items-start gap-[10px]">
                  <Text accessibilityRole="header" className="min-w-0 flex-1 font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-foreground">
                    {ticket.subject}
                  </Text>
                  <CollabStatus label={ticket.status.label} tone={resultTone(ticket.status.tone)} />
                </View>
                <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{ticket.category}</Text>
                <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">
                  {ticket.openedBy} · {ticketTime(ticket.createdAt, new Date())}
                </Text>
              </View>
            }
            ItemSeparatorComponent={Gap}
            renderItem={({ item }) => <TicketBubble message={item} onOpenImage={open} />}
          />
          <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
            <ToastLift />
            {ticket.canReply ? (
              <>
                {attach ? <TicketImages images={images} limits={ticket.limits} disabled={sending} onChange={setImages} /> : null}
                <Input
                  value={body}
                  onChangeText={(value) => {
                    setBody(value);
                    setFailed(null);
                  }}
                  editable={!sending}
                  accessibilityLabel="Răspuns"
                  multiline
                  textAlignVertical="top"
                  maxLength={ticket.limits.bodyMax}
                  placeholder="Scrie un mesaj pentru echipa de suport…"
                  placeholderTextColor={chrome.placeholder}
                  className="max-h-[140px] min-h-[52px] bg-card text-[16px] leading-[22px]"
                />
                {failed ? (
                  <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
                    {failed}
                  </Text>
                ) : null}
                <View className="flex-row gap-[10px]">
                  {attach ? null : (
                    <Button variant="tinted" className="min-h-[52px] flex-1" disabled={sending} onPress={() => setAttach(true)}>
                      Atașează imagini
                    </Button>
                  )}
                  <Button className="min-h-[52px] flex-1" disabled={sending} onPress={send}>
                    {stage === "upload" ? TICKET_UPLOADING : stage === "send" ? TICKET_SENDING : TICKET_REPLY_SEND}
                  </Button>
                </View>
              </>
            ) : (
              <Text className="py-[6px] text-center font-m text-[14px] leading-[20px] text-muted-foreground">{ticket.closedNote}</Text>
            )}
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}

function Gap() {
  return <View className="h-[14px]" />;
}
