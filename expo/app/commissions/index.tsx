import { router, useFocusEffect } from "expo-router";
import { Rise, useRise } from "@/components/app/Rise";
import { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices, Field } from "@/components/app/Choices";
import { Empty } from "@/components/app/Empty";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { CommissionCard, DayInput, LinesCard, ResultSkeleton, SmallButton, WebNote } from "@/components/app/ResultParts";
import { Segments } from "@/components/app/Segments";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { mergeById } from "@/lib/developments";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import {
  COMMISSION_ADD,
  COMMISSION_EMPTY_NOTE,
  COMMISSION_EMPTY_TITLE,
  COMMISSION_REPORTS,
  commissionFilterCount,
  type CommissionFilters,
  commissionListInput,
  type CommissionsPage,
  COMMISSIONS_TITLE,
  CURRENCIES,
  type Currency,
  NO_COMMISSION_FILTERS,
  withAll,
} from "@/lib/results";
import { ownerActionProblem, resultsLoadProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { useHabiRoom } from "@/lib/habi-bubble-store";

/** Comisioane: what the agent sees on the site's page — the list, the filters and the totals in the display currency. */
export default function CommissionsScreen() {
  // The last row can be scrolled above Habi's bubble.
  const habiRoom = useHabiRoom();
  const rise = useRise();
  const { fetchCommissions } = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [filters, setFilters] = useState<CommissionFilters>(NO_COMMISSION_FILTERS);
  const [currency, setCurrency] = useState<Currency>("EUR");
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<CommissionsPage | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const turn = useRef(0);
  const current = useRef({ filters, currency });
  current.current = { filters, currency };
  // A half-typed day is not a filter yet, so it asks for nothing new.
  const asked = useMemo(() => JSON.stringify(commissionListInput(filters, currency, 0)), [filters, currency]);
  const shown = useRef<string | null>(null);

  const load = useCallback(
    (mode: "first" | "refresh" | "quiet") => {
      const mine = ++turn.current;
      if (mode === "first") setProblem(null);
      else if (mode === "refresh") setRefreshing(true);
      fetchCommissions(current.current.filters, current.current.currency, 0)
        .then((page) => {
          if (mine !== turn.current) return;
          setProblem(null);
          setLoaded(page);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          if (mode === "refresh") toast.error(ownerActionProblem(error, "Lista nu a putut fi reîmprospătată."));
          else if (mode === "first") setProblem(resultsLoadProblem(error, "commissions"));
        })
        .finally(() => {
          if (mine === turn.current) setRefreshing(false);
        });
    },
    [fetchCommissions, toast],
  );

  useFocusEffect(
    useCallback(() => {
      if (shown.current === asked) load("quiet");
      else {
        shown.current = asked;
        load("first");
      }
    }, [asked, load]),
  );

  const loadMore = () => {
    if (!loaded || loaded.nextOffset === null || loadingMore || refreshing) return;
    const mine = turn.current;
    setLoadingMore(true);
    fetchCommissions(filters, currency, loaded.nextOffset)
      .then((page) => {
        if (mine === turn.current) setLoaded((was) => (was ? { ...page, commissions: mergeById(was.commissions, page.commissions) } : was));
      })
      .catch((error: unknown) => {
        if (mine === turn.current) toast.error(ownerActionProblem(error, "Următoarele comisioane nu au putut fi încărcate."));
      })
      .finally(() => setLoadingMore(false));
  };

  const set = (key: keyof CommissionFilters, value: string) => setFilters((was) => ({ ...was, [key]: value }));
  const count = commissionFilterCount(filters, loaded?.isAdmin ?? false);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar icon="commissions" title={COMMISSIONS_TITLE}>
        <TopBarTitle>{COMMISSIONS_TITLE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first")} />
      ) : (
        <>
          <FlatList
            data={loaded?.commissions ?? []}
            keyExtractor={(commission) => commission.id}
            keyboardShouldPersistTaps="handled"
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 + habiRoom }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
            onEndReached={loadMore}
            onEndReachedThreshold={0.5}
            ListHeaderComponent={
              <View className="gap-[12px] pb-[12px]">
                {loaded ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{loaded.description}</Text> : null}
                <Segments label="Moneda de afișare" options={CURRENCIES} value={currency} onChange={setCurrency} radio />
                <View className="flex-row flex-wrap gap-[8px]">
                  <SmallButton label={`Filtre (${count})`} accessibilityLabel={`Filtre, ${count} active`} onPress={() => setOpen((was) => !was)} />
                  <SmallButton label={COMMISSION_REPORTS} strong onPress={() => router.push({ pathname: "/commissions/report", params: { currency } })} />
                  {count > 0 ? <SmallButton label="Șterge filtrele" onPress={() => setFilters(NO_COMMISSION_FILTERS)} /> : null}
                </View>
                {open && loaded ? (
                  <View className="gap-[12px] rounded-[18px] bg-secondary/60 p-[14px]">
                    <View className="flex-row flex-wrap gap-[10px]">
                      <DayInput label="De la" value={filters.from} onChange={(value) => set("from", value)} />
                      <DayInput label="Până la" value={filters.to} onChange={(value) => set("to", value)} />
                    </View>
                    {loaded.isAdmin ? (
                      <Field label="Agent">
                        <Choices label="Agent" options={withAll(loaded.choices.agents, "Toți")} value={filters.agent} onChange={(value) => set("agent", value)} />
                      </Field>
                    ) : null}
                    <Field label="Tranzacție">
                      <Choices label="Tranzacție" options={withAll(loaded.choices.kinds)} value={filters.kind} onChange={(value) => set("kind", value)} />
                    </Field>
                    <Field label="Tip proprietate">
                      <Choices label="Tip proprietate" options={withAll(loaded.choices.types)} value={filters.ptype} onChange={(value) => set("ptype", value)} />
                    </Field>
                    <Field label="Stare">
                      <Choices label="Stare" options={withAll(loaded.choices.statuses)} value={filters.status} onChange={(value) => set("status", value)} />
                    </Field>
                  </View>
                ) : null}
                {loaded && loaded.total > 0 ? (
                  <View className="gap-[8px]">
                    <Text accessibilityRole="header" className="font-mb text-[15px] leading-[21px] text-foreground">
                      {loaded.totals.count}
                    </Text>
                    <LinesCard lines={loaded.totals.lines} />
                  </View>
                ) : null}
              </View>
            }
            ListEmptyComponent={
              !loaded ? (
                <ResultSkeleton label="Se încarcă comisioanele" />
              ) : count > 0 ? (
                <Empty title="Niciun comision găsit" description="Niciun comision nu se potrivește cu filtrele alese." action={{ label: "Șterge filtrele", onPress: () => setFilters(NO_COMMISSION_FILTERS) }} />
              ) : (
                <Empty title={COMMISSION_EMPTY_TITLE} description={COMMISSION_EMPTY_NOTE} action={{ label: COMMISSION_ADD, onPress: () => router.push("/commissions/edit") }} />
              )
            }
            ItemSeparatorComponent={Gap}
            ListFooterComponent={
              loadingMore ? (
                <ActivityIndicator className="py-[16px]" color={colors.mutedForeground} />
              ) : loaded && loaded.commissions.length > 0 ? (
                <View className="pt-[16px]">
                  <WebNote>{loaded.webNote}</WebNote>
                </View>
              ) : undefined
            }
            renderItem={({ item, index }) => (
            <Rise by={rise} index={index}>
              <CommissionCard commission={item} onPress={() => router.push({ pathname: "/commissions/[id]", params: { id: item.id } })} />
            </Rise>
          )}
          />
          <View className="border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
            <ToastLift />
            <Button className="min-h-[52px]" onPress={() => router.push("/commissions/edit")}>
              {COMMISSION_ADD}
            </Button>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}

function Gap() {
  return <View className="h-[10px]" />;
}
