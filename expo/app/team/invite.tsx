import * as Crypto from "expo-crypto";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Field } from "@/components/app/Choices";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { type AdminRequest, adminRequest, answeredAdminRequest, EMPTY_INVITE, type InviteDraft, inviteInput, invitePayload, inviteProblem, sendLock, type Team, TEAM_INVITE, TEAM_INVITE_SEND, TEAM_INVITE_SENDING } from "@/lib/admin";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { problemStatus } from "@/lib/problems";
import { adminActionProblem, adminLoadProblem, useStore } from "@/lib/store";
import { useChrome } from "@/lib/theme";

/** „Adaugă agent”: name, email and mobile phone, as in the site's dialog; the agent gets one invitation email. */
export default function TeamInviteScreen() {
  const { fetchTeam, inviteAgent } = useStore();
  const insets = useSafeAreaInsets();
  const chrome = useChrome();
  const toast = useToast();
  const [team, setTeam] = useState<Team | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [draft, setDraft] = useState<InviteDraft>(EMPTY_INVITE);
  const [failed, setFailed] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const lock = useRef(sendLock()).current;
  const request = useRef<AdminRequest | null>(null);

  const load = useCallback(() => {
    setProblem(null);
    fetchTeam()
      .then(setTeam)
      .catch((error: unknown) => setProblem(adminLoadProblem(error, "team")));
  }, [fetchTeam]);
  useEffect(load, [load]);

  const set = (key: keyof InviteDraft, value: string) => {
    setDraft((was) => ({ ...was, [key]: value }));
    setFailed(null);
  };

  const send = () => {
    const stop = inviteProblem(draft);
    if (stop) {
      setFailed(stop);
      return;
    }
    if (!lock.take()) return;
    const sent = adminRequest(request.current, invitePayload(draft), () => Crypto.randomUUID());
    request.current = sent;
    setSending(true);
    setFailed(null);
    inviteAgent(inviteInput(draft, sent.id))
      .then((answer) => {
        request.current = answeredAdminRequest(sent);
        success();
        toast.show({ message: answer.message });
        router.back();
      })
      .catch((error: unknown) => {
        // A refusal the CRM wrote closes the request; no answer at all keeps its key for the retry.
        if (problemStatus(error) !== null) request.current = answeredAdminRequest(sent);
        lock.free();
        setSending(false);
        setFailed(adminActionProblem(error, "Invitația nu a putut fi trimisă. Încearcă din nou."));
      });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>{TEAM_INVITE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={load} />
      ) : !team ? (
        <View accessibilityLabel="Se încarcă formularul" className="gap-[14px] px-[20px] pt-[12px]">
          {[0, 1, 2].map((i) => (
            <View key={i} className="h-[52px] rounded-[14px] bg-card" />
          ))}
        </View>
      ) : (
        <>
          <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 14 }]}>
            <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{team.canInvite ? team.inviteNote : (team.upgradeHint ?? team.inviteNote)}</Text>
            <Field label="Nume complet">
              <Input value={draft.name} onChangeText={(value) => set("name", value)} accessibilityLabel="Nume complet" autoCapitalize="words" textContentType="name" autoComplete="name" placeholderTextColor={chrome.placeholder} className="bg-card text-[16px] leading-[22px]" />
            </Field>
            <Field label="Email">
              <Input value={draft.email} onChangeText={(value) => set("email", value)} accessibilityLabel="Email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} textContentType="emailAddress" autoComplete="email" placeholderTextColor={chrome.placeholder} className="bg-card text-[16px] leading-[22px]" />
            </Field>
            <Field label="Telefon mobil">
              <Input value={draft.phone} onChangeText={(value) => set("phone", value)} accessibilityLabel="Telefon mobil" keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" placeholder="0722 123 456" placeholderTextColor={chrome.placeholder} className="bg-card text-[16px] leading-[22px]" />
            </Field>
          </ScrollView>
          <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
            <ToastLift />
            {failed ? (
              <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
                {failed}
              </Text>
            ) : null}
            <Button className="min-h-[52px]" disabled={sending || !team.canInvite} onPress={send}>
              {sending ? TEAM_INVITE_SENDING : TEAM_INVITE_SEND}
            </Button>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}
