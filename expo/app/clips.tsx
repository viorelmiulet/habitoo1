import { router, useFocusEffect } from "expo-router";
import { Rise, useRise } from "@/components/app/Rise";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { RowsSkeleton } from "@/components/app/DevelopmentParts";
import { Empty } from "@/components/app/Empty";
import { ClipCard } from "@/components/app/MediaParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { mergeById } from "@/lib/developments";
import { readable } from "@/lib/layout";
import { type Clips, CLIPS_TITLE } from "@/lib/media";
import type { OwnerProblem } from "@/lib/owner-listings";
import { mediaLoadProblem, ownerActionProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { useHabiRoom } from "@/lib/habi-bubble-store";

/** Clipurile mele: the clips the agent generated on the site, newest first, with the music each one used. */
export default function ClipsScreen() {
  // The last row can be scrolled above Habi's bubble.
  const habiRoom = useHabiRoom();
  const rise = useRise();
  const { fetchClips } = useStore();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const [loaded, setLoaded] = useState<Clips | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const turn = useRef(0);
  const seen = useRef(false);

  const load = useCallback(
    (mode: "first" | "refresh" | "quiet") => {
      const mine = ++turn.current;
      if (mode === "first") setProblem(null);
      else if (mode === "refresh") setRefreshing(true);
      fetchClips(1)
        .then((page) => {
          if (mine !== turn.current) return;
          setLoaded(page);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          if (mode === "refresh") toast.error(ownerActionProblem(error, "Clipurile nu au putut fi reîmprospătate."));
          else if (mode === "first") setProblem(mediaLoadProblem(error, "clips"));
        })
        .finally(() => {
          if (mine === turn.current) setRefreshing(false);
        });
    },
    [fetchClips, toast],
  );
  useFocusEffect(
    useCallback(() => {
      load(seen.current ? "quiet" : "first");
      seen.current = true;
    }, [load]),
  );

  const loadMore = () => {
    if (!loaded || loaded.nextPage === null || loadingMore || refreshing) return;
    const mine = turn.current;
    setLoadingMore(true);
    fetchClips(loaded.nextPage)
      .then((page) => {
        if (mine !== turn.current) return;
        setLoaded((was) => (was ? { ...page, clips: mergeById(was.clips, page.clips) } : was));
      })
      .catch((error: unknown) => {
        if (mine === turn.current) toast.error(ownerActionProblem(error, "Următoarele clipuri nu au putut fi încărcate."));
      })
      .finally(() => setLoadingMore(false));
  };

  return (
    <View className="flex-1 bg-background">
      <TopBar icon="clips" title={CLIPS_TITLE}>
        <TopBarTitle>{CLIPS_TITLE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first")} />
      ) : (
        <FlatList
          data={loaded?.clips ?? []}
          keyExtractor={(clip) => clip.id}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24 + habiRoom }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={
            loaded ? (
              <View className="gap-[10px] pb-[12px]">
                <Text accessibilityRole="header" className="font-mb text-[15px] leading-[21px] text-foreground">
                  {loaded.totalLabel}
                </Text>
                <View className="rounded-[16px] bg-card p-[14px]">
                  <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{loaded.note}</Text>
                </View>
              </View>
            ) : undefined
          }
          ListEmptyComponent={!loaded ? <RowsSkeleton label="Se încarcă clipurile" /> : <Empty title={loaded.empty} description="Clipurile pe care le generezi pe site apar aici." action={{ label: "Reîncarcă", onPress: () => load("first") }} />}
          ItemSeparatorComponent={Gap}
          ListFooterComponent={loadingMore ? <ActivityIndicator className="py-[16px]" color={colors.mutedForeground} /> : undefined}
          renderItem={({ item, index }) => (
            <Rise by={rise} index={index}>
              <ClipCard clip={item} onOpenProperty={(id) => router.push({ pathname: "/property/[id]", params: { id } })} />
            </Rise>
          )}
        />
      )}
    </View>
  );
}

function Gap() {
  return <View className="h-[10px]" />;
}
