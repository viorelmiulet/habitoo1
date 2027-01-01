import { router, useFocusEffect } from "expo-router";
import { Rise, useRise } from "@/components/app/Rise";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DevelopmentCard, RowsSkeleton } from "@/components/app/DevelopmentParts";
import { Empty } from "@/components/app/Empty";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { Pills } from "@/components/app/Pills";
import { SearchField } from "@/components/app/SearchField";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { type Development, DEVELOPMENT_RESYNC_TITLE, developmentFilterInput, type DevelopmentPage, developmentStatusOptions, developmentsTotal, mergeById, NO_DEVELOPMENT_FILTERS } from "@/lib/developments";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { developmentLoadProblem, ownerActionProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { useHabiRoom } from "@/lib/habi-bubble-store";

type Loaded = Pick<DevelopmentPage, "total" | "nextOffset" | "statuses" | "canResync" | "webNote"> & { developments: Development[] };

/** Ansambluri: the agency's developments, searched and filtered by status as on the site. */
export default function DevelopmentsScreen() {
  // The last row can be scrolled above Habi's bubble.
  const habiRoom = useHabiRoom();
  const rise = useRise();
  const { developmentFilters: filters, setDevelopmentFilters, fetchDevelopments } = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [query, setQuery] = useState(filters.q);
  const turn = useRef(0);
  const asked = useMemo(() => JSON.stringify(developmentFilterInput(filters, 0)), [filters]);
  const current = useRef(filters);
  current.current = filters;
  const shown = useRef<string | null>(null);

  const load = useCallback(
    (mode: "first" | "refresh" | "quiet") => {
      const mine = ++turn.current;
      if (mode === "first") {
        setLoaded(null);
        setProblem(null);
      } else if (mode === "refresh") setRefreshing(true);
      fetchDevelopments(current.current, 0)
        .then((page) => {
          if (mine !== turn.current) return;
          setProblem(null);
          setLoaded(page);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          if (mode === "refresh") toast.error(ownerActionProblem(error, "Lista nu a putut fi reîmprospătată."));
          else if (mode === "first") setProblem(developmentLoadProblem(error, "list"));
        })
        .finally(() => {
          if (mine === turn.current) setRefreshing(false);
        });
    },
    [fetchDevelopments, toast],
  );

  // The first look and every change of search or status load from the start; coming back from a development
  // (an edit, an allocation) refreshes the rows quietly.
  useFocusEffect(
    useCallback(() => {
      if (shown.current === asked) load("quiet");
      else {
        shown.current = asked;
        load("first");
      }
    }, [asked, load]),
  );

  // The search runs after a pause in typing.
  useEffect(() => {
    if (query.trim() === current.current.q.trim()) return;
    const timer = setTimeout(() => setDevelopmentFilters({ ...current.current, q: query }), 500);
    return () => clearTimeout(timer);
  }, [query, setDevelopmentFilters]);

  const loadMore = () => {
    if (!loaded || loaded.nextOffset === null || loadingMore || refreshing) return;
    const mine = turn.current;
    setLoadingMore(true);
    fetchDevelopments(current.current, loaded.nextOffset)
      .then((page) => {
        if (mine !== turn.current) return;
        setLoaded((was) => (was ? { ...page, developments: mergeById(was.developments, page.developments) } : was));
      })
      .catch((error: unknown) => {
        if (mine === turn.current) toast.error(ownerActionProblem(error, "Următoarele ansambluri nu au putut fi încărcate."));
      })
      .finally(() => setLoadingMore(false));
  };

  const narrowed = filters.q.trim() !== "" || filters.status !== "";
  const clear = () => {
    setQuery("");
    setDevelopmentFilters(NO_DEVELOPMENT_FILTERS);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar icon="developments" title="Ansambluri">
        <TopBarTitle>Ansambluri</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first")} />
      ) : (
        <FlatList
          data={loaded?.developments ?? []}
          keyExtractor={(development) => development.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24 + habiRoom }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={
            <View className="gap-[10px] pb-[10px]">
              <SearchField value={query} onChangeText={setQuery} placeholder="Nume, dezvoltator sau oraș" accessibilityLabel="Caută ansambluri" onSubmitEditing={() => setDevelopmentFilters({ ...filters, q: query })} />
              {loaded ? <Pills label="Status" options={developmentStatusOptions(loaded.statuses)} isOn={(value) => value === filters.status} onToggle={(value) => setDevelopmentFilters({ ...filters, status: value === filters.status ? "" : value })} /> : null}
              {loaded ? (
                <View className="flex-row items-center justify-between gap-[8px]">
                  <Text accessibilityRole="header" className="flex-1 font-mb text-[15px] leading-[21px] text-foreground">
                    {developmentsTotal(loaded.total)}
                  </Text>
                  {loaded.canResync ? (
                    <Pressable accessibilityRole="button" onPress={() => router.push("/developments/resync")} className="min-h-[44px] justify-center rounded-full bg-primary/15 px-[14px] active:opacity-70">
                      <Text className="font-mb text-[14px] leading-[19px] text-foreground dark:text-brass-text">{DEVELOPMENT_RESYNC_TITLE}</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            !loaded ? (
              <RowsSkeleton label="Se încarcă ansamblurile" tall />
            ) : narrowed ? (
              <Empty title="Niciun ansamblu găsit" description="Niciun ansamblu nu se potrivește cu căutarea și statusul ales." action={{ label: "Șterge filtrele", onPress: clear }} />
            ) : (
              <Empty title="Niciun ansamblu" description={loaded.webNote} action={{ label: "Reîncarcă", onPress: () => load("first") }} />
            )
          }
          ItemSeparatorComponent={Gap}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator className="py-[16px]" color={colors.mutedForeground} />
            ) : loaded && loaded.developments.length > 0 ? (
              <Text className="pt-[16px] text-center font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{loaded.webNote}</Text>
            ) : undefined
          }
          renderItem={({ item, index }) => (
            <Rise by={rise} index={index}>
              <DevelopmentCard development={item} onPress={() => router.push({ pathname: "/developments/[id]", params: { id: item.id } })} />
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
