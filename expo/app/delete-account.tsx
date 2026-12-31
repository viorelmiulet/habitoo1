import * as Crypto from "expo-crypto";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { ACCOUNT_DELETION as copy, accountDeletionTicket } from "@/lib/account-deletion";
import { sendLock } from "@/lib/admin";
import { readable } from "@/lib/layout";
import { adminActionProblem, useStore } from "@/lib/store";

/** „Șterge contul”: what it means, one confirmation, then the request goes to the Habitoo team as a ticket. */
export default function DeleteAccountScreen() {
  const { fetchTickets, createTicket } = useStore();
  const insets = useSafeAreaInsets();
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const lock = useRef(sendLock()).current;
  // One key for the whole visit: a retry after a lost answer finds the ticket already opened.
  const requestId = useRef<string | null>(null);

  const send = () => {
    if (!lock.take()) return;
    requestId.current ??= Crypto.randomUUID();
    const input = accountDeletionTicket(requestId.current);
    setSending(true);
    setFailed(null);
    fetchTickets()
      .then((tickets) => createTicket(input, [], tickets.limits))
      .then((answer) => setTicketId(answer.id))
      .catch((error: unknown) => {
        lock.free();
        setFailed(adminActionProblem(error, copy.failed));
      })
      .finally(() => setSending(false));
  };

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>{copy.title}</TopBarTitle>
      </TopBar>
      <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 14 }]}>
        {ticketId ? (
          <View accessibilityLiveRegion="polite" className="gap-[10px] rounded-[20px] bg-card p-[16px]">
            <Text accessibilityRole="header" className="font-mb text-[18px] leading-[24px] text-foreground">
              {copy.doneTitle}
            </Text>
            <Text className="font-m text-[15px] leading-[21px] text-muted-foreground">{copy.done}</Text>
            <Button variant="tinted" className="mt-[4px] min-h-[52px]" onPress={() => router.replace({ pathname: "/tickets/[id]", params: { id: ticketId } })}>
              {copy.see}
            </Button>
          </View>
        ) : (
          <>
            <Text className="font-m text-[15px] leading-[21px] text-foreground">{copy.intro}</Text>
            <View className="gap-[10px] rounded-[20px] bg-card p-[16px]">
              {copy.points.map((point) => (
                <View key={point} className="flex-row gap-[10px]">
                  <Text className="font-mb text-[15px] leading-[21px] text-muted-foreground">•</Text>
                  <Text className="flex-1 font-m text-[15px] leading-[21px] text-foreground">{point}</Text>
                </View>
              ))}
            </View>
            {failed ? (
              <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
                {failed}
              </Text>
            ) : null}
            {asking ? (
              <View className="gap-[10px] rounded-[20px] bg-card p-[16px]">
                <Text accessibilityRole="header" className="font-mb text-[16px] leading-[22px] text-foreground">
                  {copy.question}
                </Text>
                <Button className="min-h-[52px]" disabled={sending} onPress={send}>
                  {sending ? copy.sending : copy.confirm}
                </Button>
                <Button variant="ghost" className="min-h-[48px]" disabled={sending} onPress={() => setAsking(false)}>
                  {copy.cancel}
                </Button>
              </View>
            ) : (
              <Button variant="tinted" className="min-h-[52px]" onPress={() => setAsking(true)}>
                {copy.ask}
              </Button>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
