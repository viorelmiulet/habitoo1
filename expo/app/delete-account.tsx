import * as Crypto from "expo-crypto";
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/app/Icon";
import { LoadError } from "@/components/app/LoadError";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { ACCOUNT_DELETION as copy, accountDeletionRequest, canRequestDeletion } from "@/lib/account-deletion";
import { sendLock } from "@/lib/admin";
import type { GetMobileAccountDeletionOutput } from "@/lib/api.gen";
import { readable } from "@/lib/layout";
import { problemText } from "@/lib/problems";
import { leaveThisPhone } from "@/lib/sign-in-gate";
import { useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

/**
 * „Șterge contul”: what follows, the password again and a confirmation; the only administrator of an agency also
 * writes the agency's name. After the CRM confirms, access is closed everywhere and this phone leaves the account.
 */
export default function DeleteAccountScreen() {
  const { fetchAccountDeletion, requestAccountDeletion } = useStore();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const [view, setView] = useState<GetMobileAccountDeletionOutput | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [agencyName, setAgencyName] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [done, setDone] = useState<{ title: string; message: string } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const lock = useRef(sendLock()).current;
  // One key for the whole visit: a retry after a lost answer finds the request already opened.
  const requestId = useRef<string | null>(null);

  const load = useCallback(() => {
    setProblem(null);
    fetchAccountDeletion()
      .then(setView)
      .catch((error: unknown) => setProblem(problemText(error, copy.loadFailed)));
  }, [fetchAccountDeletion]);
  useEffect(load, [load]);

  const form = { password, agencyName, confirmed };
  const ready = canRequestDeletion(view, form);

  const send = () => {
    if (!view || !ready || !lock.take()) return;
    requestId.current ??= Crypto.randomUUID();
    setSending(true);
    setFailed(null);
    requestAccountDeletion(accountDeletionRequest(requestId.current, view, form))
      .then((answer) => {
        if (answer.done) {
          setPassword("");
          setDone({ title: answer.title ?? view.title, message: answer.message });
          return;
        }
        lock.free();
        setFailed(answer.message);
      })
      .catch((error: unknown) => {
        lock.free();
        setFailed(problemText(error, copy.failed));
      })
      .finally(() => setSending(false));
  };

  const leave = () => {
    setLeaving(true);
    // The session is already closed on the server; this only clears it from the phone.
    leaveThisPhone().catch(() => setLeaving(false));
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View className="flex-1 bg-background">
        <TopBar>
          <TopBarTitle>{copy.title}</TopBarTitle>
        </TopBar>
        <ScrollView
          contentInsetAdjustmentBehavior="never"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 14 }]}
        >
          {done ? (
            <View accessibilityLiveRegion="polite" className="gap-[10px] rounded-[20px] bg-card p-[16px]">
              <Text accessibilityRole="header" className="font-mb text-[18px] leading-[24px] text-foreground">
                {done.title}
              </Text>
              <Text className="font-m text-[15px] leading-[21px] text-foreground">{done.message}</Text>
              <Button className="mt-[4px] min-h-[52px]" disabled={leaving} onPress={leave}>
                {copy.leave}
              </Button>
            </View>
          ) : problem ? (
            <View className="mx-[-20px]">
              <LoadError message={problem} onRetry={load} />
            </View>
          ) : !view ? (
            <View accessibilityLabel="Se încarcă" className="gap-[12px]">
              <View className="h-[44px] rounded-[12px] bg-muted" />
              <View className="h-[220px] rounded-[20px] bg-muted" />
              <View className="h-[52px] rounded-[16px] bg-muted" />
            </View>
          ) : view.refusal ? (
            <View className="rounded-[20px] bg-card p-[16px]">
              <Text className="font-ms text-[15px] leading-[21px] text-foreground">{view.refusal}</Text>
            </View>
          ) : (
            <>
              <Text className={view.state === "sole_admin" ? "font-mb text-[16px] leading-[22px] text-foreground" : "font-m text-[15px] leading-[21px] text-foreground"}>{view.intro}</Text>
              <View className="gap-[10px] rounded-[20px] bg-card p-[16px]">
                {view.points.map((point) => (
                  <View key={point} className="flex-row gap-[10px]">
                    <Text className="font-mb text-[15px] leading-[21px] text-muted-foreground">•</Text>
                    <Text className="flex-1 font-m text-[15px] leading-[21px] text-foreground">{point}</Text>
                  </View>
                ))}
              </View>
              {view.kept ? (
                <View className="gap-[4px] rounded-[20px] bg-card p-[16px]">
                  <Text accessibilityRole="header" className="font-mb text-[14px] leading-[19px] text-muted-foreground">
                    {copy.keptTitle}
                  </Text>
                  <Text className="font-m text-[15px] leading-[21px] text-foreground">{view.kept}</Text>
                </View>
              ) : null}

              {view.agency ? (
                <View className="gap-[6px]">
                  <Text className="font-mb text-[14px] leading-[19px] text-foreground">{view.agency.label}</Text>
                  <Input
                    accessibilityLabel={view.agency.label}
                    value={agencyName}
                    onChangeText={setAgencyName}
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!sending}
                    className="min-h-[52px] bg-card"
                  />
                  <Text className="font-m text-[13px] leading-[18px] text-muted-foreground dark:font-ms">{view.agency.hint}</Text>
                </View>
              ) : null}

              <View className="gap-[6px]">
                <Text className="font-mb text-[14px] leading-[19px] text-foreground">{view.passwordLabel}</Text>
                <Input
                  accessibilityLabel={view.passwordLabel}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="current-password"
                  textContentType="password"
                  editable={!sending}
                  className="min-h-[52px] bg-card"
                />
                <Text className="font-m text-[13px] leading-[18px] text-muted-foreground dark:font-ms">{view.passwordHint}</Text>
              </View>

              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: confirmed, disabled: sending }}
                disabled={sending}
                onPress={() => setConfirmed((before) => !before)}
                className="min-h-[52px] flex-row items-center gap-[12px] rounded-[16px] bg-card px-[14px] py-[12px] active:opacity-80"
              >
                <View className={confirmed ? "h-[26px] w-[26px] items-center justify-center rounded-[8px] bg-primary" : "h-[26px] w-[26px] rounded-[8px] border-2 border-muted-foreground"}>
                  {confirmed ? <Icon name="check" size={16} color={colors.primaryForeground} weight={2.6} /> : null}
                </View>
                <Text className="flex-1 font-ms text-[15px] leading-[21px] text-foreground">{view.confirm}</Text>
              </Pressable>

              {failed ? (
                <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
                  {failed}
                </Text>
              ) : null}

              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: !ready || sending }}
                disabled={!ready || sending}
                onPress={send}
                className={ready && !sending ? "min-h-[52px] items-center justify-center rounded-[16px] bg-destructive px-[16px] py-[12px] active:opacity-80" : "min-h-[52px] items-center justify-center rounded-[16px] bg-muted px-[16px] py-[12px]"}
              >
                <Text className={ready && !sending ? "text-center font-mb text-[16px] leading-[22px] text-destructive-foreground" : "text-center font-mb text-[16px] leading-[22px] text-muted-foreground"}>
                  {sending ? copy.sending : view.button}
                </Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}
