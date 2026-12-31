import * as Crypto from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices } from "@/components/app/Choices";
import { LoadError } from "@/components/app/LoadError";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { COLLAB_REPORT_NOTE, type CollabModerationMode, collabMenu, collabModerationCopy, collabReportInput, type CollabThread } from "@/lib/collaboration";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { ownerActionProblem, useStore } from "@/lib/store";
import { useChrome } from "@/lib/theme";

const MODES: readonly string[] = ["report", "block", "unblock"];

/**
 * Opened from the proposal's menu (IP3). „Raportează” sends the chosen reason to the Habitoo team as a ticket;
 * „Blochează agenția” says what stops before it happens and „Deblochează agenția” what comes back. The server
 * decides who may block: the screen only shows what it was told.
 */
export default function CollaborationModerationScreen() {
  const params = useLocalSearchParams<{ id: string; mode: string }>();
  const id = params.id;
  const mode: CollabModerationMode = MODES.includes(params.mode) ? (params.mode as CollabModerationMode) : "report";
  const { fetchCollabThread, reportCollabProposal, setCollabBlock } = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const chrome = useChrome();
  const [thread, setThread] = useState<CollabThread | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const lock = useRef(false);
  // One key for the whole visit: a retry after a lost answer finds the ticket already opened.
  const requestId = useRef<string | null>(null);

  const load = useCallback(() => {
    setProblem(null);
    fetchCollabThread(id)
      .then(setThread)
      .catch((error: unknown) => setProblem(ownerActionProblem(error, "Propunerea nu a putut fi încărcată.")));
  }, [fetchCollabThread, id]);
  useEffect(load, [load]);

  const moderation = thread?.moderation ?? null;
  const allowed = collabMenu(thread).some((item) => item.mode === mode);
  const copy = collabModerationCopy(mode, moderation?.agencyName ?? "agenția");
  const report = moderation && mode === "report" ? collabReportInput(moderation, reason, details) : null;
  const ready = mode === "report" ? report !== null : allowed;

  const act = () => {
    if (!ready || lock.current) return;
    lock.current = true;
    setBusy(true);
    setFailed(null);
    const run =
      mode === "report" && report
        ? reportCollabProposal(id, report, (requestId.current ??= Crypto.randomUUID())).then((answer) => answer.message)
        : setCollabBlock(id, mode === "block").then(() => (mode === "block" ? "Agenția a fost blocată." : "Agenția a fost deblocată."));
    run
      .then((message) => {
        success();
        toast.show({ message });
        if (router.canGoBack()) router.back();
        else router.replace({ pathname: "/collaboration/proposal/[id]", params: { id } });
      })
      .catch((error: unknown) => {
        lock.current = false;
        setFailed(ownerActionProblem(error, mode === "report" ? "Raportarea nu a putut fi trimisă. Încearcă din nou." : "Blocarea nu a putut fi schimbată. Încearcă din nou."));
      })
      .finally(() => setBusy(false));
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View className="flex-1 bg-background">
        <TopBar>
          <TopBarTitle>{mode === "report" ? "Raportează" : mode === "block" ? "Blochează agenția" : "Deblochează agenția"}</TopBarTitle>
        </TopBar>
        <ScrollView
          contentInsetAdjustmentBehavior="never"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 14 }]}
        >
          {problem ? (
            <View className="mx-[-20px]">
              <LoadError message={problem} onRetry={load} />
            </View>
          ) : !thread ? (
            <View accessibilityLabel="Se încarcă" className="gap-[12px]">
              <View className="h-[28px] w-4/5 rounded-full bg-muted" />
              <View className="h-[180px] rounded-[20px] bg-muted" />
              <View className="h-[52px] rounded-[16px] bg-muted" />
            </View>
          ) : !moderation || !allowed ? (
            <View className="rounded-[20px] bg-card p-[16px]">
              <Text className="font-ms text-[15px] leading-[21px] text-foreground">
                {mode === "report" ? "Raportarea nu este disponibilă pentru această propunere." : "Doar administratorul agenției poate bloca sau debloca o agenție."}
              </Text>
            </View>
          ) : (
            <>
              <Text accessibilityRole="header" className="font-mx tracking-[-0.55px] text-[22px] leading-[28px] text-foreground">
                {copy.title}
              </Text>
              <Text className="font-m text-[15px] leading-[21px] text-muted-foreground">
                {thread.propertyTitle} · {moderation.agencyName}
              </Text>
              {mode === "report" ? (
                <>
                  <Text className="font-m text-[15px] leading-[21px] text-foreground">{COLLAB_REPORT_NOTE}</Text>
                  <View className="gap-[8px]">
                    <Text className="font-mb text-[14px] leading-[19px] text-foreground">Motivul</Text>
                    <Choices label="Motivul raportării" options={moderation.reasons} value={reason} onChange={setReason} />
                  </View>
                  <View className="gap-[6px]">
                    <Text className="font-mb text-[14px] leading-[19px] text-foreground">Detalii (opțional)</Text>
                    <Input
                      value={details}
                      onChangeText={setDetails}
                      multiline
                      maxLength={moderation.detailsMax}
                      placeholder="Ce s-a întâmplat?"
                      placeholderTextColor={chrome.placeholder}
                      accessibilityLabel="Detalii"
                      className="min-h-[96px] bg-card text-[15px] leading-[21px]"
                    />
                  </View>
                </>
              ) : (
                <View className="gap-[10px] rounded-[20px] bg-card p-[16px]">
                  {copy.points.map((point) => (
                    <View key={point} className="flex-row gap-[10px]">
                      <Text className="font-mb text-[15px] leading-[21px] text-muted-foreground">•</Text>
                      <Text className="flex-1 font-m text-[15px] leading-[21px] text-foreground">{point}</Text>
                    </View>
                  ))}
                </View>
              )}
              {failed ? (
                <Text accessibilityLiveRegion="polite" className="font-ms text-[15px] leading-[21px] text-destructive">
                  {failed}
                </Text>
              ) : null}
              <Button className="min-h-[52px]" disabled={!ready || busy} accessibilityState={{ disabled: !ready || busy }} style={!ready || busy ? { opacity: 0.5 } : undefined} onPress={act}>
                {busy ? copy.busy : copy.action}
              </Button>
              <Button variant="ghost" className="min-h-[48px]" disabled={busy} onPress={() => (router.canGoBack() ? router.back() : router.replace("/collaboration"))}>
                Renunță
              </Button>
            </>
          )}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}
