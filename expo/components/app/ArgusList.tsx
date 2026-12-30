import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Empty } from "@/components/app/Empty";
import { Icon } from "@/components/app/Icon";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import {
  activeArgusFilters,
  ARGUS_LIVE_NOTE,
  argusAdded,
  argusFacts,
  type ArgusListing,
  argusNotConnected,
  argusPrice,
  argusProblem,
  argusSearchInput,
  type ArgusStatus,
  argusTotal,
  NO_ARGUS_FILTERS,
} from "@/lib/argus";
import { readable } from "@/lib/layout";
import { mergeOwnerPage, type OwnerProblem } from "@/lib/owner-listings";
import { problemText, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

type Loaded = { listings: ArgusListing[]; total: number; hasMore: boolean; page: number };

/**
 * The Argus tab of Anunțuri particulari: a live search at Argus through the CRM, by the site's rules. Nothing is
 * kept; the owner's phone is asked for only on the listing's page, when the agent taps.
 */
export function ArgusList() {
  const { argusFilters: filters, setArgusFilters, fetchArgusStatus, fetchArgusListings } = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [status, setStatus] = useState<ArgusStatus | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const turn = useRef(0);
  const asked = useMemo(() => JSON.stringify(argusSearchInput(filters, 1)), [filters]);
  const current = useRef(filters);
  current.current = filters;

  const loadStatus = useCallback(() => {
    setProblem(null);
    setStatus(null);
    fetchArgusStatus()
      .then(setStatus)
      .catch((error: unknown) => setProblem(argusProblem(error, "list")));
  }, [fetchArgusStatus]);
  useEffect(loadStatus, [loadStatus]);

  const connected = status?.connected === true;
  const load = useCallback(
    (mode: "first" | "refresh") => {
      const mine = ++turn.current;
      if (mode === "first") {
        setLoaded(null);
        setProblem(null);
      } else setRefreshing(true);
      // Pulling down asks Argus again; otherwise the same search within five minutes is answered from memory.
      fetchArgusListings(current.current, 1, mode === "refresh")
        .then((page) => {
          if (mine !== turn.current) return;
          setProblem(null);
          setLoaded({ listings: page.listings, total: page.total, hasMore: page.hasMore, page: 1 });
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          if (mode === "refresh") toast.show({ message: problemText(error, "Lista nu a putut fi reîmprospătată.") });
          else setProblem(argusProblem(error, "list"));
        })
        .finally(() => {
          if (mine === turn.current) setRefreshing(false);
        });
    },
    [fetchArgusListings, toast],
  );

  useEffect(() => {
    if (connected) load("first");
    // `asked` stands for the filters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, connected]);

  const loadMore = () => {
    if (!loaded || !loaded.hasMore || loadingMore || refreshing) return;
    const mine = turn.current;
    const next = loaded.page + 1;
    setLoadingMore(true);
    fetchArgusListings(current.current, next)
      .then((page) => {
        if (mine !== turn.current) return;
        setLoaded((was) => (was ? { listings: mergeOwnerPage(was.listings, page.listings), total: page.total, hasMore: page.hasMore, page: next } : was));
      })
      .catch((error: unknown) => {
        if (mine === turn.current) toast.show({ message: problemText(error, "Următoarele anunțuri nu au putut fi încărcate.") });
      })
      .finally(() => setLoadingMore(false));
  };

  if (problem) return <OwnerProblemView problem={problem} onRetry={status ? () => load("first") : loadStatus} />;
  if (!status) return <ArgusSkeleton />;
  if (!status.connected) {
    const words = argusNotConnected(status);
    return (
      <View accessibilityRole="alert" className="mx-[20px] mt-[16px] gap-[6px] rounded-[20px] bg-card p-[16px]">
        <Text accessibilityRole="header" className="font-mx text-[18px] leading-[24px] text-foreground">
          {words.title}
        </Text>
        <Text className="font-m text-[15px] leading-[21px] text-muted-foreground">{words.message}</Text>
        <Pressable accessibilityRole="button" onPress={loadStatus} className="mt-[10px] min-h-[48px] items-center justify-center rounded-[14px] bg-secondary px-[16px] active:opacity-80">
          <Text className="font-mb text-[15px] leading-[20px] text-foreground">Verifică din nou</Text>
        </Pressable>
      </View>
    );
  }

  const active = activeArgusFilters(filters);
  return (
    <FlatList
      data={loaded?.listings ?? []}
      keyExtractor={(listing) => listing.id}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 20, paddingTop: 8, paddingBottom: insets.bottom + 24 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={
        loaded ? (
          <View className="gap-[2px] pb-[10px]">
            <Text accessibilityRole="header" className="font-mb text-[15px] leading-[21px] text-foreground">
              {argusTotal(loaded.total)}
            </Text>
            <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{ARGUS_LIVE_NOTE}</Text>
          </View>
        ) : undefined
      }
      ListEmptyComponent={
        !loaded ? (
          <ArgusSkeleton flush />
        ) : active > 0 ? (
          <Empty title="Niciun anunț găsit" description="Încearcă alte filtre." action={{ label: "Șterge filtrele", onPress: () => setArgusFilters(NO_ARGUS_FILTERS) }} />
        ) : (
          <Empty title="Niciun anunț găsit" description="Argus nu are acum anunțuri de la proprietari pentru această căutare." action={{ label: "Reîncarcă", onPress: () => load("refresh") }} />
        )
      }
      ItemSeparatorComponent={Gap}
      ListFooterComponent={loadingMore ? <ActivityIndicator className="py-[16px]" color={colors.mutedForeground} /> : undefined}
      renderItem={({ item }) => <ArgusCard listing={item} />}
    />
  );
}

function Gap() {
  return <View className="h-[10px]" />;
}

function ArgusSkeleton({ flush }: { flush?: boolean }) {
  return (
    <View accessibilityLabel="Se încarcă anunțurile Argus" className={flush ? "gap-[10px]" : "gap-[10px] px-[20px] pt-[12px]"}>
      {Array.from({ length: 5 }, (_, i) => (
        <View key={i} className="gap-[8px] rounded-[18px] bg-card p-[14px]">
          <View className="h-[18px] w-2/5 rounded-full bg-muted" />
          <View className="h-[14px] w-4/5 rounded-full bg-muted" />
          <View className="h-[14px] w-3/5 rounded-full bg-muted" />
        </View>
      ))}
    </View>
  );
}

/** One Argus listing. As on the site, the list asks Argus for no photos: a page is one search. */
function ArgusCard({ listing }: { listing: ArgusListing }) {
  const colors = useThemeColors();
  const facts = argusFacts(listing);
  const price = argusPrice(listing);
  const added = argusAdded(listing.date);
  const photos = listing.hasImage ? "are poze" : "fără poze";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[listing.title, price, listing.transactionLabel, facts, listing.place, listing.sourceName, added, photos].filter(Boolean).join(", ")}
      onPress={() => router.push({ pathname: "/owner-listings/argus/[id]", params: { id: listing.id } })}
      className="gap-[2px] rounded-[18px] bg-card p-[14px] active:opacity-80"
    >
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
      <View className="mt-[4px] flex-row items-start gap-[6px]">
        <Icon name="doc" size={14} color={colors.mutedForeground} />
        <Text className="flex-1 font-ms text-[12px] leading-[16px] text-muted-foreground" numberOfLines={2}>
          {["Argus", listing.sourceName, added, photos].filter(Boolean).join(" · ")}
        </Text>
      </View>
    </Pressable>
  );
}
