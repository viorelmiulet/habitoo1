import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Rise, useRise } from "@/components/app/Rise";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { OfferCard, ProposalRow } from "@/components/app/CollabParts";
import { Empty } from "@/components/app/Empty";
import { Icon } from "@/components/app/Icon";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { SearchField } from "@/components/app/SearchField";
import { Segments } from "@/components/app/Segments";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { useNow } from "@/components/native";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import {
  activeCollabFilters,
  clearCollabFilters,
  COLLAB_EMPTY,
  COLLAB_TAB_TITLES,
  collabFilterInput,
  type CollabOffer,
  type CollabOverview,
  type CollabProposals,
  type CollabTab,
  collabTabs,
  collabTotal,
  collabWaiting,
  mergeCollabOffers,
} from "@/lib/collaboration";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { collabLoadProblem, ownerActionProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { useHabiRoom } from "@/lib/habi-bubble-store";

type Loaded = { offers: CollabOffer[]; total: number; nextOffset: number | null };

/** Colaborare: the partner agencies' offers, the proposals sent and the requests received — the site's three lists. */
export default function CollaborationScreen() {
  // The last row can be scrolled above Habi's bubble.
  const habiRoom = useHabiRoom();
  const rise = useRise();
  const params = useLocalSearchParams<{ tab?: string }>();
  const store = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const now = useNow("minute");
  const { collabFilters: filters, setCollabFilters, collabTab, setCollabTab, fetchCollaboration, fetchCollabOffers, fetchCollabProposals } = store;
  const [overview, setOverview] = useState<CollabOverview | null>(null);
  const [overviewProblem, setOverviewProblem] = useState<OwnerProblem | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [proposals, setProposals] = useState<CollabProposals | null>(null);
  const [proposalsProblem, setProposalsProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [query, setQuery] = useState(filters.q);
  const turn = useRef(0);
  const loadedFor = useRef<string | null>(null);
  const asked = useMemo(() => JSON.stringify(collabFilterInput(filters, 0)), [filters]);
  const current = useRef(filters);
  current.current = filters;

  // A notification about a proposal that names none opens the lists on the requests received.
  useEffect(() => {
    if (params.tab === "incoming" || params.tab === "outgoing") setCollabTab(params.tab);
  }, [params.tab, setCollabTab]);

  const participating = overview ? overview.participating : true;
  const tab: CollabTab = !participating && collabTab === "offers" ? "outgoing" : collabTab;

  const loadOverview = useCallback(() => {
    setOverviewProblem(null);
    fetchCollaboration()
      .then(setOverview)
      .catch((error: unknown) => setOverviewProblem(collabLoadProblem(error, "offers")));
  }, [fetchCollaboration]);

  const loadOffers = useCallback(
    (mode: "first" | "refresh") => {
      const mine = ++turn.current;
      if (mode === "first") {
        setLoaded(null);
        setProblem(null);
      } else setRefreshing(true);
      fetchCollabOffers(current.current, 0)
        .then((page) => {
          if (mine !== turn.current) return;
          setProblem(null);
          setLoaded({ offers: page.offers, total: page.total, nextOffset: page.nextOffset });
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          if (mode === "refresh") toast.error(ownerActionProblem(error, "Lista nu a putut fi reîmprospătată."));
          else setProblem(collabLoadProblem(error, "offers"));
        })
        .finally(() => {
          if (mine === turn.current) setRefreshing(false);
        });
    },
    [fetchCollabOffers, toast],
  );

  const loadProposals = useCallback(
    (mode: "first" | "refresh") => {
      if (mode === "refresh") setRefreshing(true);
      else setProposalsProblem(null);
      fetchCollabProposals()
        .then((lists) => {
          setProposalsProblem(null);
          setProposals(lists);
        })
        .catch((error: unknown) => {
          if (mode === "refresh") toast.error(ownerActionProblem(error, "Lista nu a putut fi reîmprospătată."));
          else setProposalsProblem(collabLoadProblem(error, "proposals"));
        })
        .finally(() => setRefreshing(false));
    },
    [fetchCollabProposals, toast],
  );

  useEffect(loadOverview, [loadOverview]);
  // Coming back from a proposal or an offer shows what changed there: a new status, a message, a proposal sent.
  useFocusEffect(
    useCallback(() => {
      loadProposals("first");
    }, [loadProposals]),
  );

  useEffect(() => {
    if (loadedFor.current === asked) return;
    loadedFor.current = asked;
    loadOffers("first");
    // `asked` stands for the filters: the same choices typed differently do not reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  // The search runs after a pause in typing.
  useEffect(() => {
    if (query.trim() === current.current.q.trim()) return;
    const timer = setTimeout(() => setCollabFilters({ ...current.current, q: query }), 500);
    return () => clearTimeout(timer);
  }, [query, setCollabFilters]);

  const loadMore = () => {
    if (!loaded || loaded.nextOffset === null || loadingMore || refreshing) return;
    const mine = turn.current;
    setLoadingMore(true);
    fetchCollabOffers(current.current, loaded.nextOffset)
      .then((page) => {
        if (mine !== turn.current) return;
        setLoaded((was) => (was ? { offers: mergeCollabOffers(was.offers, page.offers), total: page.total, nextOffset: page.nextOffset } : was));
      })
      .catch((error: unknown) => {
        if (mine === turn.current) toast.error(ownerActionProblem(error, "Următoarele oferte nu au putut fi încărcate."));
      })
      .finally(() => setLoadingMore(false));
  };

  const active = activeCollabFilters(filters);
  const narrowed = active > 0 || filters.q.trim() !== "";
  const clear = () => {
    setQuery("");
    setCollabFilters({ ...clearCollabFilters(filters), q: "" });
  };
  const tabs = collabTabs(participating, { offers: loaded?.total ?? null, outgoing: proposals?.outgoing.length ?? null, incoming: proposals?.incoming.length ?? null });
  const list = tab === "incoming" ? proposals?.incoming : proposals?.outgoing;
  const waiting = tab === "incoming" && proposals ? collabWaiting(proposals.incomingPending) : null;
  const contentStyle = [readable, { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24 + habiRoom }];

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar flush icon="collaboration" title="Colaborare">
        <TopBarTitle>Colaborare</TopBarTitle>
        {tab === "offers" ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={active === 0 ? "Filtre" : active === 1 ? "Filtre, un filtru activ" : `Filtre, ${active} filtre active`}
            onPress={() => router.push("/collaboration/filters")}
            className="h-[44px] min-w-[44px] flex-row items-center justify-center gap-[6px] rounded-full bg-card px-[12px] active:opacity-70"
          >
            <Icon name="sliders" size={20} color={colors.foreground} weight={2} />
            {active > 0 ? (
              <View className="min-h-[20px] min-w-[20px] items-center justify-center rounded-full bg-brass px-[5px]">
                <Text className="font-mb text-[12px] leading-[16px] text-[#0e1e2b]">{active}</Text>
              </View>
            ) : null}
          </Pressable>
        ) : null}
      </TopBar>
      {overviewProblem ? (
        <OwnerProblemView problem={overviewProblem} onRetry={loadOverview} />
      ) : (
        <>
          {overview?.notice ? (
            <View accessibilityRole="alert" className="mx-[20px] mt-[8px] gap-[4px] rounded-[16px] bg-[#f5ecd9] p-[14px] dark:bg-[#463b25]">
              <Text className="font-mb text-[15px] leading-[21px] text-[#4d3a0c] dark:text-[#f0dcae]">{overview.notice.title}</Text>
              <Text className="font-m text-[14px] leading-[20px] text-[#4d3a0c] dark:text-[#f0dcae]">{overview.notice.text}</Text>
            </View>
          ) : null}
          <View className="px-[20px] pb-[2px] pt-[8px]">
            <Segments options={tabs} value={tab} onChange={setCollabTab} label="Listele de colaborare" />
          </View>
          {tab === "offers" ? (
            problem ? (
              <OwnerProblemView problem={problem} onRetry={() => loadOffers("first")} />
            ) : (
              <FlatList
                key="offers"
                data={loaded?.offers ?? []}
                keyExtractor={(offer) => offer.id}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                contentInsetAdjustmentBehavior="never"
                contentContainerStyle={contentStyle}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadOffers("refresh")} tintColor={colors.mutedForeground} />}
                onEndReached={loadMore}
                onEndReachedThreshold={0.5}
                ListHeaderComponent={
                  <View className="gap-[10px] pb-[10px]">
                    <SearchField value={query} onChangeText={setQuery} placeholder="Titlu, oraș, zonă sau referință" accessibilityLabel="Caută în ofertele partenere" onSubmitEditing={() => setCollabFilters({ ...filters, q: query })} />
                    {loaded ? (
                      <Text accessibilityRole="header" className="font-mb text-[15px] leading-[21px] text-foreground">
                        {collabTotal(loaded.total)}
                      </Text>
                    ) : null}
                  </View>
                }
                ListEmptyComponent={
                  !loaded ? (
                    <ListSkeleton label="Se încarcă ofertele" tall />
                  ) : narrowed ? (
                    <Empty title="Nicio ofertă găsită" description="Nicio ofertă nu se potrivește cu căutarea și filtrele alese." action={{ label: "Șterge filtrele", onPress: clear }} />
                  ) : (
                    <Empty title="Nicio ofertă de colaborare" description="Ofertele deschise spre colaborare de alte agenții Habitoo apar aici." action={{ label: "Reîncarcă", onPress: () => loadOffers("first") }} />
                  )
                }
                ItemSeparatorComponent={Gap}
                ListFooterComponent={loadingMore ? <ActivityIndicator className="py-[16px]" color={colors.mutedForeground} /> : undefined}
                renderItem={({ item, index }) => (
            <Rise by={rise} index={index}>
              <OfferCard offer={item} onPress={() => router.push({ pathname: "/collaboration/offer/[id]", params: { id: item.id } })} />
            </Rise>
          )}
              />
            )
          ) : proposalsProblem && !proposals ? (
            <OwnerProblemView problem={proposalsProblem} onRetry={() => loadProposals("first")} />
          ) : (
            <FlatList
              key={tab}
              data={list ?? []}
              keyExtractor={(proposal) => proposal.id}
              contentInsetAdjustmentBehavior="never"
              contentContainerStyle={contentStyle}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadProposals("refresh")} tintColor={colors.mutedForeground} />}
              ListHeaderComponent={
                <View className="gap-[2px] pb-[10px]">
                  <Text accessibilityRole="header" className="font-mb text-[15px] leading-[21px] text-foreground">
                    {COLLAB_TAB_TITLES[tab]}
                  </Text>
                  {waiting ? <Text className="font-ms text-[14px] leading-[20px] text-brass-text">{waiting}</Text> : null}
                </View>
              }
              ListEmptyComponent={
                !proposals ? (
                  <ListSkeleton label="Se încarcă propunerile" />
                ) : tab === "outgoing" && participating ? (
                  <Empty title={COLLAB_EMPTY.outgoing.title} description={COLLAB_EMPTY.outgoing.text} action={{ label: "Vezi ofertele", onPress: () => setCollabTab("offers") }} />
                ) : (
                  <Empty title={COLLAB_EMPTY[tab === "incoming" ? "incoming" : "outgoing"].title} description={COLLAB_EMPTY[tab === "incoming" ? "incoming" : "outgoing"].text} />
                )
              }
              ItemSeparatorComponent={Gap}
              renderItem={({ item, index }) => (
            <Rise by={rise} index={index}>
              <ProposalRow proposal={item} now={now} onPress={() => router.push({ pathname: "/collaboration/proposal/[id]", params: { id: item.id } })} />
            </Rise>
          )}
            />
          )}
        </>
      )}
    </KeyboardAvoidingView>
  );
}

function Gap() {
  return <View className="h-[10px]" />;
}

/** The shape of the rows that are on their way. */
function ListSkeleton({ label, tall }: { label: string; tall?: boolean }) {
  return (
    <View accessibilityLabel={label} className="gap-[10px]">
      {Array.from({ length: 4 }, (_, i) => (
        <View key={i} className="flex-row gap-[12px] rounded-[18px] bg-card p-[10px]">
          <View className={tall ? "h-[104px] w-[104px] rounded-[12px] bg-muted" : "h-[64px] w-[64px] rounded-[12px] bg-muted"} />
          <View className="flex-1 justify-center gap-[8px]">
            <View className="h-[18px] w-2/5 rounded-full bg-muted" />
            <View className="h-[14px] w-4/5 rounded-full bg-muted" />
            <View className="h-[14px] w-3/5 rounded-full bg-muted" />
          </View>
        </View>
      ))}
    </View>
  );
}
