import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices } from "@/components/app/Choices";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { LinesCard, ResultSkeleton, ResultStatus } from "@/components/app/ResultParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { DateField } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { asCommissionStatus, COMMISSION_EDIT, COMMISSION_SAVING, COMMISSION_STATUS_SAVE, type CommissionDetail, dayDate, isoDay, saveLock } from "@/lib/results";
import { ownerActionProblem, resultsLoadProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

/** One commission: everything saved on it, and — for whoever may change it on the site — its status and the way to edit it. */
export default function CommissionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { fetchCommission, setCommissionStatus } = useStore();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const [detail, setDetail] = useState<CommissionDetail | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [collected, setCollected] = useState<Date>(() => new Date());
  const [failed, setFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const lock = useRef(saveLock()).current;

  const load = useCallback(
    (mode: "first" | "refresh") => {
      if (mode === "refresh") setRefreshing(true);
      else setProblem(null);
      return fetchCommission(id)
        .then((answer) => {
          setDetail(answer);
          setStatus(answer.status);
          setCollected(dayDate(answer.collectedAt ?? ""));
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (mode === "refresh") toast.error(ownerActionProblem(error, "Comisionul nu a putut fi reîmprospătat."));
          else setProblem(resultsLoadProblem(error, "commission"));
        })
        .finally(() => setRefreshing(false));
    },
    [id, fetchCommission, toast],
  );
  useFocusEffect(
    useCallback(() => {
      void load("first");
    }, [load]),
  );

  const chosen = status ? asCommissionStatus(status) : null;
  const changed = detail !== null && chosen !== null && (chosen !== detail.status || (chosen === "collected" && isoDay(collected) !== (detail.collectedAt ?? "")));

  const save = () => {
    if (!detail || !chosen || !changed || !lock.take()) return;
    setSaving(true);
    setFailed(null);
    setCommissionStatus(detail.id, chosen, isoDay(collected))
      .then((answer) => {
        success();
        toast.show({ message: answer.message });
        return load("refresh");
      })
      .catch((error: unknown) => setFailed(ownerActionProblem(error, "Starea nu a putut fi schimbată. Încearcă din nou.")))
      .finally(() => {
        lock.free();
        setSaving(false);
      });
  };

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>Comision</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => void load("first")} />
      ) : !detail ? (
        <View className="px-[20px] pt-[12px]">
          <ResultSkeleton label="Se încarcă comisionul" />
        </View>
      ) : (
        <>
          <ScrollView
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: detail.editable ? 24 : insets.bottom + 24, gap: 14 }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load("refresh")} tintColor={colors.mutedForeground} />}
          >
            <View className="gap-[8px]">
              <Text accessibilityRole="header" className="font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-foreground">
                {detail.title}
              </Text>
              <ResultStatus label={detail.statusLabel} tone={detail.tone} />
            </View>
            {detail.lock ? (
              <View className="rounded-[16px] bg-card p-[14px]">
                <Text className="font-ms text-[14px] leading-[20px] text-foreground">{detail.lock}</Text>
              </View>
            ) : null}
            <LinesCard lines={detail.rows} />
            {detail.editable && detail.statuses.length > 0 ? (
              <View className="gap-[10px] rounded-[18px] bg-card p-[14px]">
                <Text accessibilityRole="header" className="font-mb text-[16px] leading-[22px] text-foreground">
                  Schimbă starea
                </Text>
                <Choices label="Stare" options={detail.statuses} value={status} onChange={(value) => { setStatus(value); setFailed(null); }} />
                {chosen === "collected" ? <DateField label="Data încasării" value={collected} onChange={setCollected} /> : null}
                {failed ? (
                  <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
                    {failed}
                  </Text>
                ) : null}
                <Button variant="tinted" className="min-h-[48px]" disabled={!changed || saving} style={!changed || saving ? { opacity: 0.5 } : undefined} onPress={save}>
                  {saving ? COMMISSION_SAVING : COMMISSION_STATUS_SAVE}
                </Button>
              </View>
            ) : null}
          </ScrollView>
          {detail.editable ? (
            <View className="border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
              <ToastLift />
              <Button className="min-h-[52px]" onPress={() => router.push({ pathname: "/commissions/edit", params: { id: detail.id } })}>
                {COMMISSION_EDIT}
              </Button>
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}
