import { router } from "expo-router";
import { Rise, useRise } from "@/components/app/Rise";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ArgusList } from "@/components/app/ArgusList";
import { Empty } from "@/components/app/Empty";
import { Icon } from "@/components/app/Icon";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { OwnerTabs } from "@/components/app/OwnerTabs";
import { Photo } from "@/components/app/Photo";
import { SearchField } from "@/components/app/SearchField";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { useNow } from "@/components/native";
import { Text } from "@/components/ui/Text";
import { activeArgusFilters } from "@/lib/argus";
import { readable } from "@/lib/layout";
import {
  activeOwnerFilters,
  clearOwnerFilters,
  mergeOwnerPage,
  ownerAge,
  ownerFacts,
  ownerFilterInput,
  type OwnerListing,
  ownerNewToday,
  ownerPrice,
  type OwnerProblem,
  ownerTotal,
} from "@/lib/owner-listings";
import { ownerActionProblem, ownerLoadProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { useToast } from "@/components/ui/Toast";
import { useHabiRoom } from "@/lib/habi-bubble-store";

type Loaded = { listings: OwnerListing[]; total: number; newToday: number; hasMore: boolean; page: number };

/** Anunțuri particulari: MAP Habitoo (the owners' listings, searched, filtered and sorted as on the site) and the Argus tab. */
export default function OwnerListingsScreen() {
  // The last row can be scrolled above Habi's bubble.
  const habiRoom = useHabiRoom();
  const rise = useRise();
  const store = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const now = useNow("minute");
  const { ownerFilters: filters, setOwnerFilters, fetchOwnerListings, ownerTab: tab, setOwnerTab } = store;
  const onMap = tab === "map";
  // Which filters the list on screen was asked with: the Argus tab never loads the Habitoo list, as on the site.
  const loadedFor = useRef<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [query, setQuery] = useState(filters.q);
  const turn = useRef(0);
  // What the server is asked for: the list reloads only when this changes.
  const asked = useMemo(() => JSON.stringify(ownerFilterInput(filters, 0)), [filters]);
  const current = useRef(filters);
  current.current = filters;

  const load = useCallback(
    (mode: "first" | "refresh") => {
      const mine = ++turn.current;
      if (mode === "first") {
        setLoaded(null);
        setProblem(null);
      } else setRefreshing(true);
      fetchOwnerListings(current.current, 0)
        .then((page) => {
          if (mine !== turn.current) return;
          setProblem(null);
          setLoaded({ listings: page.listings, total: page.total, newToday: page.newToday, hasMore: page.hasMore, page: 0 });
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          // A refresh that fails keeps the list already on screen and says why.
          if (mode === "refresh") toast.error(ownerActionProblem(error, "Lista nu a putut fi reîmprospătată."));
          else setProblem(ownerLoadProblem(error, "list"));
        })
        .finally(() => {
          if (mine === turn.current) setRefreshing(false);
        });
    },
    [fetchOwnerListings, toast],
  );

  useEffect(() => {
    if (!onMap || loadedFor.current === asked) return;
    loadedFor.current = asked;
    load("first");
    // `asked` stands for the filters: the same choices typed differently do not reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, onMap]);

  // The search runs after a pause in typing.
  useEffect(() => {
    if (query.trim() === current.current.q.trim()) return;
    const timer = setTimeout(() => setOwnerFilters({ ...current.current, q: query }), 500);
    return () => clearTimeout(timer);
  }, [query, setOwnerFilters]);

  const loadMore = () => {
    if (!loaded || !loaded.hasMore || loadingMore || refreshing) return;
    const mine = turn.current;
    const next = loaded.page + 1;
    setLoadingMore(true);
    fetchOwnerListings(current.current, next)
      .then((page) => {
        if (mine !== turn.current) return;
        setLoaded((was) => (was ? { listings: mergeOwnerPage(was.listings, page.listings), total: page.total, newToday: page.newToday, hasMore: page.hasMore, page: next } : was));
      })
      .catch((error: unknown) => {
        if (mine === turn.current) toast.error(ownerActionProblem(error, "Următoarele anunțuri nu au putut fi încărcate."));
      })
      .finally(() => setLoadingMore(false));
  };

  const mapActive = activeOwnerFilters(filters);
  const active = onMap ? mapActive : activeArgusFilters(store.argusFilters);
  const narrowed = mapActive > 0 || filters.q.trim() !== "";
  const clear = () => {
    setQuery("");
    setOwnerFilters({ ...clearOwnerFilters(filters), q: "" });
  };
  const fresh = loaded ? ownerNewToday(loaded.newToday) : null;

  const header = (
    <View className="gap-[10px] pb-[10px]">
      <SearchField value={query} onChangeText={setQuery} placeholder="Caută: centrală, parcare, renovat…" accessibilityLabel="Caută în anunțuri după cuvinte cheie" onSubmitEditing={() => setOwnerFilters({ ...filters, q: query })} />
      {loaded ? (
        <View className="flex-row flex-wrap items-baseline gap-x-[8px]">
          <Text accessibilityRole="header" className="font-mb text-[15px] leading-[21px] text-foreground">
            {ownerTotal(loaded.total)}
          </Text>
          {fresh ? <Text className="font-ms text-[14px] leading-[20px] text-brass-text">{fresh}</Text> : null}
        </View>
      ) : null}
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar flush icon="owner-listings" title="Anunțuri particulari">
        <TopBarTitle>Anunțuri particulari</TopBarTitle>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={active === 0 ? "Filtre" : active === 1 ? "Filtre, un filtru activ" : `Filtre, ${active} filtre active`}
          onPress={() => router.push(onMap ? "/owner-listings/filters" : "/owner-listings/argus-filters")}
          className="h-[44px] min-w-[44px] flex-row items-center justify-center gap-[6px] rounded-full bg-card px-[12px] active:opacity-70"
        >
          <Icon name="sliders" size={20} color={colors.foreground} weight={2} />
          {active > 0 ? (
            <View className="min-h-[20px] min-w-[20px] items-center justify-center rounded-full bg-brass px-[5px]">
              <Text className="font-mb text-[12px] leading-[16px] text-[#0e1e2b]">{active}</Text>
            </View>
          ) : null}
        </Pressable>
      </TopBar>
      <OwnerTabs value={tab} onChange={setOwnerTab} />
      {!onMap ? (
        <ArgusList />
      ) : problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first")} />
      ) : (
        <FlatList
          data={loaded?.listings ?? []}
          keyExtractor={(listing) => listing.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24 + habiRoom }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={header}
          ListEmptyComponent={
            !loaded ? (
              <ListSkeleton />
            ) : narrowed ? (
              <Empty title="Niciun anunț găsit" description="Niciun anunț nu se potrivește cu căutarea și filtrele alese." action={{ label: "Șterge filtrele", onPress: clear }} />
            ) : (
              <Empty title="Niciun anunț încă" description="Anunțurile de la proprietari apar aici pe măsură ce sunt găsite." action={{ label: "Reîncarcă", onPress: () => load("first") }} />
            )
          }
          ItemSeparatorComponent={Gap}
          ListFooterComponent={loadingMore ? <ActivityIndicator className="py-[16px]" color={colors.mutedForeground} /> : undefined}
          renderItem={({ item, index }) => (
            <Rise by={rise} index={index}>
              <ListingCard listing={item} now={now} />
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

/** The shape of the cards that are on their way. */
function ListSkeleton() {
  return (
    <View accessibilityLabel="Se încarcă anunțurile" className="gap-[10px]">
      {Array.from({ length: 5 }, (_, i) => (
        <View key={i} className="flex-row gap-[12px] rounded-[18px] bg-card p-[10px]">
          <View className="h-[96px] w-[104px] rounded-[12px] bg-muted" />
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

/** One listing, as a row: the photo on the left, then price, title, facts, place, and where and when it appeared. */
function ListingCard({ listing, now }: { listing: OwnerListing; now: Date }) {
  const facts = ownerFacts(listing);
  const age = ownerAge(listing.firstSeenAt, now);
  const price = ownerPrice(listing);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[listing.title, price, listing.transactionLabel, facts, listing.place, listing.sourceLabel, age ? `apărut ${age}` : null].filter(Boolean).join(", ")}
      onPress={() => router.push({ pathname: "/owner-listings/[id]", params: { id: listing.id } })}
      className="flex-row gap-[12px] rounded-[18px] bg-card p-[10px] active:opacity-80"
    >
      <Photo url={listing.photoUrl} flat label={listing.photoUrl ? "Fotografia anunțului" : "Anunț fără fotografii"} style={{ width: 104, height: 96, borderRadius: 12 }} />
      <View className="min-w-0 flex-1 gap-[2px]">
        <View className="flex-row items-baseline gap-[6px]">
          <Text className="flex-1 font-mx text-[17px] leading-[23px] text-foreground" numberOfLines={1}>
            {price}
          </Text>
          {listing.transactionLabel ? <Text className="font-ms text-[12px] leading-[16px] text-muted-foreground">{listing.transactionLabel}</Text> : null}
        </View>
        <Text className="font-ms text-[14px] leading-[19px] text-foreground" numberOfLines={2}>
          {listing.title}
        </Text>
        {facts ? (
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={2}>
            {facts}
          </Text>
        ) : null}
        {listing.place ? (
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
            {listing.place}
          </Text>
        ) : null}
        <Text className="mt-[2px] font-ms text-[12px] leading-[16px] text-muted-foreground" numberOfLines={1}>
          {listing.sourceLabel}
          {age ? ` · ${age}` : ""}
          {listing.isNewToday ? <Text className="font-mb text-[12px] leading-[16px] text-brass-text"> · nou</Text> : null}
        </Text>
      </View>
    </Pressable>
  );
}
