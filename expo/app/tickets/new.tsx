import * as Crypto from "expo-crypto";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TicketImages } from "@/components/app/AdminParts";
import { Choices, Field } from "@/components/app/Choices";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { type AdminRequest, adminRequest, answeredAdminRequest, emptyTicketDraft, sendLock, TICKET_NEW_TITLE, TICKET_SEND, TICKET_SENDING, TICKET_UPLOADING, type TicketDraft, ticketInput, ticketPayload, ticketProblem, type Tickets } from "@/lib/admin";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { problemStatus } from "@/lib/problems";
import { adminActionProblem, adminLoadProblem, useStore } from "@/lib/store";
import { useChrome } from "@/lib/theme";

/** „Tichet nou”: subject, category, the message and up to four pictures from the gallery or the camera. */
export default function TicketNewScreen() {
  const { fetchTickets, createTicket } = useStore();
  const insets = useSafeAreaInsets();
  const chrome = useChrome();
  const toast = useToast();
  const [form, setForm] = useState<Tickets | null>(null);
  const [draft, setDraft] = useState<TicketDraft | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [stage, setStage] = useState<"upload" | "send" | null>(null);
  const lock = useRef(sendLock()).current;
  const request = useRef<AdminRequest | null>(null);

  const load = useCallback(() => {
    setProblem(null);
    fetchTickets()
      .then((answer) => {
        setForm(answer);
        setDraft((was) => was ?? emptyTicketDraft(answer));
      })
      .catch((error: unknown) => setProblem(adminLoadProblem(error, "tickets")));
  }, [fetchTickets]);
  useEffect(load, [load]);

  const set = (patch: Partial<TicketDraft>) => {
    setDraft((was) => (was ? { ...was, ...patch } : was));
    setFailed(null);
  };

  const send = () => {
    if (!form || !draft) return;
    const stop = ticketProblem(draft, form.limits);
    if (stop) {
      setFailed(stop);
      return;
    }
    if (!lock.take()) return;
    const sent = adminRequest(request.current, ticketPayload(draft), () => Crypto.randomUUID());
    request.current = sent;
    setStage(draft.images.length > 0 ? "upload" : "send");
    setFailed(null);
    createTicket(ticketInput(draft, sent.id), draft.images, form.limits, setStage)
      .then((answer) => {
        request.current = answeredAdminRequest(sent);
        success();
        toast.show({ message: answer.message });
        router.replace({ pathname: "/tickets/[id]", params: { id: answer.id } });
      })
      .catch((error: unknown) => {
        // The same ticket sent again keeps its key, so a retry never opens a second one.
        if (problemStatus(error) !== null && problemStatus(error) !== 422) request.current = answeredAdminRequest(sent);
        lock.free();
        setStage(null);
        setFailed(adminActionProblem(error, "Tichetul nu a putut fi trimis. Încearcă din nou."));
      });
  };
  const sending = stage !== null;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>{TICKET_NEW_TITLE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={load} />
      ) : !form || !draft ? (
        <View accessibilityLabel="Se încarcă formularul" className="gap-[14px] px-[20px] pt-[12px]">
          {[0, 1, 2].map((i) => (
            <View key={i} className="h-[52px] rounded-[14px] bg-card" />
          ))}
        </View>
      ) : (
        <>
          <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 14 }]}>
            <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">Echipa Habitoo îți răspunde direct în aplicație, în „Tichetele mele”.</Text>
            <Field label="Subiect">
              <Input value={draft.subject} onChangeText={(subject) => set({ subject })} editable={!sending} accessibilityLabel="Subiect" maxLength={form.limits.subjectMax} placeholder="Ex. Nu pot încărca fotografii la o proprietate" placeholderTextColor={chrome.placeholder} className="bg-card text-[16px] leading-[22px]" />
            </Field>
            <Field label="Categorie">
              <Choices label="Categorie" options={form.categories} value={draft.category} onChange={(category) => set({ category })} />
            </Field>
            <Field label="Mesaj">
              <Input value={draft.body} onChangeText={(body) => set({ body })} editable={!sending} accessibilityLabel="Mesaj" multiline textAlignVertical="top" maxLength={form.limits.bodyMax} placeholder="Descrie ce ai încercat să faci și ce s-a întâmplat." placeholderTextColor={chrome.placeholder} className="min-h-[130px] bg-card text-[16px] leading-[22px]" />
            </Field>
            <Field label="Imagini (opțional)">
              <TicketImages images={draft.images} limits={form.limits} disabled={sending} onChange={(images) => set({ images })} />
            </Field>
          </ScrollView>
          <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
            <ToastLift />
            {failed ? (
              <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
                {failed}
              </Text>
            ) : null}
            <Button className="min-h-[52px]" disabled={sending} onPress={send}>
              {stage === "upload" ? TICKET_UPLOADING : stage === "send" ? TICKET_SENDING : TICKET_SEND}
            </Button>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}
