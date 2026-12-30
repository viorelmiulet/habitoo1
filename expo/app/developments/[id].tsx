import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Fact } from "@/components/app/Choices";
import { DevelopmentStatus, JobCard, RowsSkeleton, UnitRow } from "@/components/app/DevelopmentParts";
import { Gallery, SectionName } from "@/components/app/OwnerListingParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { DEVELOPMENT_ALLOCATE_SHORT, DEVELOPMENT_ALLOCATE_TITLE, DEVELOPMENT_BACKGROUND_NOTE, DEVELOPMENT_POLL_MS, developmentBusy, type DevelopmentDetail, type DevelopmentUnit, mergeById, unitsTotal } from "@/lib/developments";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { developmentLoadProblem, ownerActionProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

type Units = { units: DevelopmentUnit[]; total: number; nextOffset: number | null };

/** A development's page: photos, main data, what runs in the background, then its units, a page at a time. */
export default function DevelopmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { fetchDevelopment, fetchDevelopmentUnits } = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [detail, setDetail] = useState<DevelopmentDetail | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [units, setUnits] = useState<Units | null>(null);
  const [unitsFailed, setUnitsFailed] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const turn = useRef(0);
  const wasBusy = useRef(false);
  const list = useRef<FlatList<DevelopmentUnit>>(null);

  const loadUnits = useCallback(() => {
    const mine = ++turn.current;
    setUnitsFailed(null);
    return fetchDevelopmentUnits(id, 0)
      .then((page) => {
        if (mine === turn.current) setUnits(page);
      })
      .catch((error: unknown) => {
        if (mine === turn.current) setUnitsFailed(ownerActionProblem(error, "Unitățile nu au putut fi încărcate."));
      });
  }, [id, fetchDevelopmentUnits]);

  const loadDetail = useCallback(
    (quiet: boolean) =>
      fetchDevelopment(id)
        .then((answer) => {
          setProblem(null);
          setDetail(answer);
          // A job that has just ended changed the units: read them again.
          const busy = developmentBusy(answer);
          if (wasBusy.current && !busy) void loadUnits();
          // A job that has just started is shown: its card sits above the units the agent may have scrolled into.
          if (busy && !wasBusy.current) list.current?.scrollToOffset({ offset: 0, animated: true });
          wasBusy.current = busy;
        })
        .catch((error: unknown) => {
          if (!quiet) setProblem(developmentLoadProblem(error, "development"));
        }),
    [id, fetchDevelopment, loadUnits],
  );

  // Coming back from the edit form, the portals or an allocation shows what changed there.
  useFocusEffect(
    useCallback(() => {
      void loadDetail(false);
      void loadUnits();
    }, [loadDetail, loadUnits]),
  );

  // While something runs on the server, the screen asks again; the work itself never depends on the app being open.
  const busy = developmentBusy(detail);
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => void loadDetail(true), DEVELOPMENT_POLL_MS);
    return () => clearInterval(timer);
  }, [busy, loadDetail]);

  const loadMore = () => {
    if (!units || units.nextOffset === null || loadingMore || refreshing) return;
    const mine = turn.current;
    setLoadingMore(true);
    fetchDevelopmentUnits(id, units.nextOffset)
      .then((page) => {
        if (mine !== turn.current) return;
        setUnits((was) => (was ? { units: mergeById(was.units, page.units), total: page.total, nextOffset: page.nextOffset } : was));
      })
      .catch((error: unknown) => {
        if (mine === turn.current) toast.error(ownerActionProblem(error, "Următoarele unități nu au putut fi încărcate."));
      })
      .finally(() => setLoadingMore(false));
  };

  const refresh = () => {
    setRefreshing(true);
    void Promise.all([loadDetail(true), loadUnits()]).finally(() => setRefreshing(false));
  };

  const header = detail ? (
    <View className="gap-[14px] pb-[12px]">
      {detail.photos.length > 0 ? <Gallery images={detail.photos.map((photo) => photo.url)} /> : null}
      <View className="gap-[6px]">
        <Text accessibilityRole="header" className="font-mx tracking-[-0.6px] text-[24px] leading-[30px] text-foreground">
          {detail.name}
        </Text>
        <DevelopmentStatus status={detail.status} label={detail.statusLabel} />
      </View>
      {detail.allocation || detail.unitOperation ? (
        <View className="gap-[10px]">
          {detail.allocation ? <JobCard job={detail.allocation} /> : null}
          {detail.unitOperation ? <JobCard job={detail.unitOperation} /> : null}
          {busy ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{DEVELOPMENT_BACKGROUND_NOTE}</Text> : null}
        </View>
      ) : null}
      {detail.rows.length > 0 ? (
        <View className="overflow-hidden rounded-[18px] bg-card">
          {detail.rows.map((row, i) => (
            <Fact key={row.label} label={row.label} value={row.value} first={i === 0} />
          ))}
        </View>
      ) : null}
      {detail.description ? (
        <View className="gap-[6px]">
          <SectionName>Descriere</SectionName>
          <Text selectable className="font-m text-[15px] leading-[22px] text-foreground">
            {detail.description}
          </Text>
        </View>
      ) : null}
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{detail.webNote}</Text>
      <View className="gap-[2px] pt-[6px]">
        <SectionName>Unități</SectionName>
        {units ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{unitsTotal(units.total)}</Text> : null}
      </View>
    </View>
  ) : (
    <View accessibilityLabel="Se încarcă ansamblul" className="gap-[12px] pb-[12px]">
      <View className="h-[220px] rounded-[20px] bg-muted" />
      <View className="h-[26px] w-3/5 rounded-full bg-muted" />
      <View className="h-[160px] rounded-[18px] bg-card" />
    </View>
  );

  return (
    <View className="flex-1 bg-background">
      <TopBar flush>
        <TopBarTitle>Ansamblu</TopBarTitle>
        {detail?.canEdit ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Editează datele principale" onPress={() => router.push({ pathname: "/developments/edit", params: { id } })} className="min-h-[44px] min-w-[44px] justify-center rounded-full bg-card px-[14px] active:opacity-70">
            <Text className="font-mb text-[15px] leading-[20px] text-foreground">Editează</Text>
          </Pressable>
        ) : null}
      </TopBar>
      {problem && !detail ? (
        <OwnerProblemView problem={problem} onRetry={() => void loadDetail(false)} />
      ) : (
        <FlatList
          ref={list}
          data={detail ? (units?.units ?? []) : []}
          keyExtractor={(unit) => unit.id}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.mutedForeground} />}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={header}
          ListEmptyComponent={
            !detail ? undefined : unitsFailed ? (
              <View accessibilityRole="alert" className="gap-[8px] rounded-[16px] bg-card p-[14px]">
                <Text className="font-ms text-[15px] leading-[21px] text-foreground">{unitsFailed}</Text>
                <Button variant="tinted" className="min-h-[44px]" onPress={() => void loadUnits()}>
                  Reîncearcă
                </Button>
              </View>
            ) : !units ? (
              <RowsSkeleton label="Se încarcă unitățile" />
            ) : (
              <Text className="py-[8px] font-m text-[15px] leading-[21px] text-muted-foreground">{detail.canEdit ? "Ansamblul nu are încă unități. Alocă proprietăți din portofoliu cu butonul de jos." : "Ansamblul nu are încă unități."}</Text>
            )
          }
          ItemSeparatorComponent={Gap}
          ListFooterComponent={loadingMore ? <ActivityIndicator className="py-[16px]" color={colors.mutedForeground} /> : undefined}
          renderItem={({ item }) => <UnitRow unit={item} onPress={() => router.push({ pathname: "/property/[id]", params: { id: item.id } })} />}
        />
      )}
      {detail ? (
        <View className="flex-row gap-[10px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
          <ToastLift />
          <Button className="min-h-[52px] flex-1" onPress={() => router.push({ pathname: "/developments/portals", params: { id } })}>
            Portaluri
          </Button>
          {detail.canEdit ? (
            <Button variant="tinted" className="min-h-[52px] flex-1" accessibilityLabel={DEVELOPMENT_ALLOCATE_TITLE} onPress={() => router.push({ pathname: "/developments/allocate", params: { id } })}>
              {DEVELOPMENT_ALLOCATE_SHORT}
            </Button>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function Gap() {
  return <View className="h-[10px]" />;
}
