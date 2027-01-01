import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Rise, useRise } from "@/components/app/Rise";
import { FlatList, KeyboardAvoidingView, Platform, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices, Field } from "@/components/app/Choices";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { AgentStats, Bars, DayInput, Kpi, KpiGrid, ResultSkeleton, SmallButton, WebNote, WeekBars } from "@/components/app/ResultParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { customReady, DEFAULT_REPORT_FILTERS, type ReportFilters, type Reports, REPORTS_TITLE, reportsInput } from "@/lib/results";
import { ownerActionProblem, resultsLoadProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { useHabiRoom } from "@/lib/habi-bubble-store";

/** Rapoarte: the site's „Rezumat” — the same periods, filters and figures, with bars that read on a phone. */
export default function ReportsScreen() {
  // The last row can be scrolled above Habi's bubble.
  const habiRoom = useHabiRoom();
  const rise = useRise();
  const { fetchReports } = useStore();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const [filters, setFilters] = useState<ReportFilters>(DEFAULT_REPORT_FILTERS);
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState<Reports | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const turn = useRef(0);
  const current = useRef(filters);
  current.current = filters;
  const ready = customReady(filters.period, filters.from, filters.to);
  const asked = useMemo(() => JSON.stringify(reportsInput(filters)), [filters]);

  const load = useCallback(
    (mode: "first" | "refresh") => {
      const mine = ++turn.current;
      if (mode === "refresh") setRefreshing(true);
      else {
        setProblem(null);
        setLoading(true);
      }
      fetchReports(current.current)
        .then((answer) => {
          if (mine !== turn.current) return;
          setReport(answer);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          if (mode === "refresh") toast.error(ownerActionProblem(error, "Rapoartele nu au putut fi reîmprospătate."));
          else setProblem(resultsLoadProblem(error, "reports"));
        })
        .finally(() => {
          if (mine !== turn.current) return;
          setRefreshing(false);
          setLoading(false);
        });
    },
    [fetchReports, toast],
  );
  useEffect(() => {
    if (ready) load("first");
  }, [asked, ready, load]);

  const set = (key: keyof ReportFilters, value: string) => setFilters((was) => ({ ...was, [key]: value }));
  const narrowed = [filters.agentId !== "all", filters.source !== "all", filters.txKind !== "all"].filter(Boolean).length;
  const shown = report && !loading ? report : null;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar icon="reports" title={REPORTS_TITLE}>
        <TopBarTitle>{REPORTS_TITLE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first")} />
      ) : (
        <FlatList
          data={shown?.agents.rows ?? []}
          keyExtractor={(agent) => agent.id}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24 + habiRoom }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
          ListHeaderComponent={
            <View className="gap-[14px] pb-[10px]">
              <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">Performanța portofoliului, a lead-urilor și a echipei.</Text>
              {report ? (
                <Field label="Perioadă">
                  <Choices label="Perioadă" options={report.periods} value={filters.period} onChange={(value) => set("period", value)} />
                </Field>
              ) : null}
              {filters.period === "custom" ? (
                <View className="gap-[6px]">
                  <View className="flex-row flex-wrap gap-[10px]">
                    <DayInput label="De la" value={filters.from} onChange={(value) => set("from", value)} />
                    <DayInput label="Până la" value={filters.to} onChange={(value) => set("to", value)} />
                  </View>
                  {ready ? null : <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">Scrie ambele date ca să vezi raportul pe interval.</Text>}
                </View>
              ) : null}
              {report ? (
                <View className="flex-row flex-wrap gap-[8px]">
                  <SmallButton label={`Filtre (${narrowed})`} accessibilityLabel={`Filtre, ${narrowed} active`} onPress={() => setOpen((was) => !was)} />
                  {narrowed > 0 ? <SmallButton label="Șterge filtrele" onPress={() => setFilters((was) => ({ ...was, agentId: "all", source: "all", txKind: "all" }))} /> : null}
                </View>
              ) : null}
              {open && report ? (
                <View className="gap-[12px] rounded-[18px] bg-secondary/60 p-[14px]">
                  <Field label="Agent">
                    <Choices label="Agent" options={report.choices.agents} value={filters.agentId} onChange={(value) => set("agentId", value)} />
                  </Field>
                  <Field label="Sursă">
                    <Choices label="Sursă" options={report.choices.sources} value={filters.source} onChange={(value) => set("source", value)} />
                  </Field>
                  <Field label="Tip tranzacție">
                    <Choices label="Tip tranzacție" options={report.choices.kinds} value={filters.txKind} onChange={(value) => set("txKind", value)} />
                  </Field>
                </View>
              ) : null}
              {!shown ? (
                <ResultSkeleton label="Se încarcă rapoartele" />
              ) : (
                <>
                  <Text accessibilityRole="header" className="font-mb text-[15px] leading-[21px] text-foreground">
                    {shown.range}
                  </Text>
                  <KpiGrid>
                    {shown.kpis.map((kpi) => (
                      <Kpi key={kpi.label} label={kpi.label} value={kpi.value} tone={kpi.tone} lines={[kpi.hint]} half />
                    ))}
                  </KpiGrid>
                  {shown.charts.map((chart) => (
                    <Bars key={chart.title} title={chart.title} rows={chart.rows} empty={chart.empty} />
                  ))}
                  <WeekBars weeks={shown.weeks} />
                  <View className="gap-[2px] pt-[4px]">
                    <Text accessibilityRole="header" className="font-mb text-[16px] leading-[22px] text-foreground">
                      {shown.agents.title}
                    </Text>
                    <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{shown.agents.note}</Text>
                  </View>
                </>
              )}
            </View>
          }
          ListEmptyComponent={shown?.agents.empty ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{shown.agents.empty}</Text> : undefined}
          ItemSeparatorComponent={Gap}
          ListFooterComponent={
            shown ? (
              <View className="pt-[16px]">
                <WebNote>{shown.webNote}</WebNote>
              </View>
            ) : undefined
          }
          renderItem={({ item, index }) => (
            <Rise by={rise} index={index}>
              <AgentStats name={item.name} columns={shown?.agents.columns ?? []} values={item.values} />
            </Rise>
          )}
        />
      )}
    </KeyboardAvoidingView>
  );
}

function Gap() {
  return <View className="h-[10px]" />;
}
