import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices, Field } from "@/components/app/Choices";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { Bars, DayInput, Kpi, MonthBars, ResultSkeleton, WebNote } from "@/components/app/ResultParts";
import { Segments } from "@/components/app/Segments";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { ALL, asCurrency, type CommissionReport, commissionReportInput, CURRENCIES, type Currency, customReady } from "@/lib/results";
import { ownerActionProblem, resultsLoadProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

/** The „Rapoarte” tab of Comisioane: the site's periods, comparisons and breakdowns, in the display currency. */
export default function CommissionReportScreen() {
  const params = useLocalSearchParams<{ currency?: string }>();
  const { fetchCommissionReport } = useStore();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const [ask, setAsk] = useState<{ preset: string; from: string; to: string; agent: string; currency: Currency }>({ preset: "month", from: "", to: "", agent: ALL, currency: asCurrency(params.currency ?? "EUR") });
  const [report, setReport] = useState<CommissionReport | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const turn = useRef(0);
  const current = useRef(ask);
  current.current = ask;
  const ready = customReady(ask.preset, ask.from, ask.to);
  const asked = useMemo(() => JSON.stringify(commissionReportInput(ask)), [ask]);

  const load = useCallback(
    (mode: "first" | "refresh") => {
      const mine = ++turn.current;
      if (mode === "refresh") setRefreshing(true);
      else {
        setProblem(null);
        setLoading(true);
      }
      fetchCommissionReport(current.current)
        .then((answer) => {
          if (mine !== turn.current) return;
          setReport(answer);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          if (mode === "refresh") toast.show({ message: ownerActionProblem(error, "Raportul nu a putut fi reîmprospătat.") });
          else setProblem(resultsLoadProblem(error, "commissionReport"));
        })
        .finally(() => {
          if (mine !== turn.current) return;
          setRefreshing(false);
          setLoading(false);
        });
    },
    [fetchCommissionReport, toast],
  );
  // A custom period asks only once both days are whole.
  useEffect(() => {
    if (ready) load("first");
  }, [asked, ready, load]);

  const set = (key: keyof typeof ask, value: string) => setAsk((was) => ({ ...was, [key]: key === "currency" ? asCurrency(value) : value }));
  const presets = report?.presets ?? [];

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>Rapoarte comisioane</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first")} />
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 14 }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
        >
          <Segments label="Moneda de afișare" options={CURRENCIES} value={ask.currency} onChange={(value) => set("currency", value)} radio />
          {presets.length > 0 ? (
            <Field label="Perioadă">
              <Choices label="Perioadă" options={presets} value={ask.preset} onChange={(value) => set("preset", value)} />
            </Field>
          ) : null}
          {ask.preset === "custom" ? (
            <View className="gap-[6px]">
              <View className="flex-row flex-wrap gap-[10px]">
                <DayInput label="De la" value={ask.from} onChange={(value) => set("from", value)} />
                <DayInput label="Până la" value={ask.to} onChange={(value) => set("to", value)} />
              </View>
              {ready ? null : <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">Scrie ambele date ca să vezi raportul pe interval.</Text>}
            </View>
          ) : null}
          {report?.isAdmin && report.agents.length > 0 ? (
            <Field label="Agent">
              <Choices label="Agent" options={report.agents} value={ask.agent} onChange={(value) => set("agent", value)} />
            </Field>
          ) : null}
          {!report || loading ? (
            <ResultSkeleton label="Se încarcă raportul" />
          ) : (
            <>
              <Text accessibilityRole="header" className="font-mb text-[15px] leading-[21px] text-foreground">
                {report.range}
              </Text>
              {report.empty ? (
                <View className="rounded-[16px] bg-card p-[14px]">
                  <Text className="font-ms text-[14px] leading-[20px] text-foreground">{report.empty}</Text>
                </View>
              ) : null}
              {report.kpis.map((kpi) => (
                <Kpi key={kpi.label} label={kpi.label} value={kpi.value} tone={kpi.tone} lines={[kpi.previous, kpi.lastYear]} />
              ))}
              <MonthBars monthly={report.monthly} />
              {report.breakdowns.map((breakdown) => (
                <Bars key={breakdown.title} title={breakdown.title} note={breakdown.note} rows={breakdown.rows} empty={report.empty} />
              ))}
              <WebNote>{report.webNote}</WebNote>
            </>
          )}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}
