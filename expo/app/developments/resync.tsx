import { ToastLift } from "@/components/ui/Toast";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ConfirmModal, Warning } from "@/components/app/DevelopmentParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { DEVELOPMENT_BACKGROUND_NOTE, DEVELOPMENT_CONFIRM, DEVELOPMENT_RESYNC_TITLE, type DevelopmentResync } from "@/lib/developments";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { developmentLoadProblem, ownerActionProblem, useStore } from "@/lib/store";

/** „Resincronizează toate”: first what there is to do, counted by the CRM; it starts only after the agent says yes. */
export default function DevelopmentsResyncScreen() {
  const { resyncDevelopments } = useStore();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<DevelopmentResync | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const lock = useRef(false);

  const check = useCallback(() => {
    setProblem(null);
    setView(null);
    resyncDevelopments("check")
      .then(setView)
      .catch((error: unknown) => setProblem(developmentLoadProblem(error, "resync")));
  }, [resyncDevelopments]);
  useEffect(check, [check]);

  const start = () => {
    if (lock.current) return;
    lock.current = true;
    setSending(true);
    setFailed(null);
    resyncDevelopments("start")
      .then((answer) => {
        success();
        setView(answer);
      })
      .catch((error: unknown) => setFailed(ownerActionProblem(error, "Resincronizarea nu a putut fi pornită. Încearcă din nou.")))
      .finally(() => {
        lock.current = false;
        setSending(false);
        setAsking(false);
      });
  };

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>{DEVELOPMENT_RESYNC_TITLE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={check} />
      ) : (
        <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 12 }]}>
          {view ? (
            <>
              <Text className="font-m text-[15px] leading-[21px] text-muted-foreground">{view.description}</Text>
              {view.message ? (
                <View accessibilityLiveRegion="polite" className="rounded-[18px] bg-card p-[16px]">
                  <Text accessibilityRole="header" className="font-mx text-[18px] leading-[24px] text-foreground">
                    {view.message}
                  </Text>
                  {view.started ? <Text className="mt-[4px] font-m text-[14px] leading-[20px] text-muted-foreground">{DEVELOPMENT_BACKGROUND_NOTE}</Text> : null}
                </View>
              ) : null}
              {view.rows.map((row) => (
                <View key={row.id} className="gap-[6px] rounded-[18px] bg-card p-[14px]">
                  <Text accessibilityRole="header" className="font-mb text-[16px] leading-[22px] text-foreground">
                    {row.name}
                  </Text>
                  {row.lines.map((line) => (
                    <View key={line.label} className="gap-[1px]">
                      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{line.label}</Text>
                      <Text className="font-ms text-[15px] leading-[21px] text-foreground">{line.value}</Text>
                    </View>
                  ))}
                </View>
              ))}
              {view.warning ? <Warning>{view.warning}</Warning> : null}
            </>
          ) : (
            <View accessibilityLabel="Se verifică ansamblurile" className="gap-[12px]">
              <View className="h-[18px] w-4/5 rounded-full bg-muted" />
              <View className="h-[120px] rounded-[18px] bg-card" />
              <View className="h-[120px] rounded-[18px] bg-card" />
            </View>
          )}
        </ScrollView>
      )}
      {view ? (
        <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
          <ToastLift />
          {failed ? (
            <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
              {failed}
            </Text>
          ) : null}
          {view.canStart ? (
            <Button className="min-h-[52px]" disabled={sending} onPress={() => setAsking(true)}>
              Pornește resincronizarea
            </Button>
          ) : (
            <Button variant="tinted" className="min-h-[52px]" onPress={() => (router.canGoBack() ? router.back() : router.replace("/developments"))}>
              Înapoi la ansambluri
            </Button>
          )}
        </View>
      ) : null}
      <ConfirmModal question={asking && view ? view.question : null} warning={view?.warning ?? null} confirm={DEVELOPMENT_CONFIRM} busy={sending} onCancel={() => setAsking(false)} onConfirm={start} />
    </View>
  );
}
