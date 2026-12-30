import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminCard } from "@/components/app/AdminParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { PlatformNote, RequestsSkeleton } from "@/components/app/PlatformParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { STATS_TITLE } from "@/lib/platform";
import type { PlatformStats } from "@/lib/platform-admin";
import { platformProblem, problemText, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

/** Statistici: the main figures of the site's „Stare agenții” and „Dashboard global”, as the CRM counts them. A figure it could not read shows „–”. */
export default function StatsScreen() {
  const { fetchPlatformStats } = useStore();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const turn = useRef(0);

  const load = useCallback(
    (mode: "first" | "refresh" | "quiet") => {
      const mine = ++turn.current;
      if (mode === "first") setProblem(null);
      else if (mode === "refresh") setRefreshing(true);
      fetchPlatformStats()
        .then((answer) => {
          if (mine !== turn.current) return;
          setStats(answer);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          if (mode === "refresh") toast.show({ message: problemText(error, "Cifrele nu au putut fi reîmprospătate.") });
          else if (mode === "first") setProblem(platformProblem(error, "Statisticile nu au putut fi încărcate"));
        })
        .finally(() => {
          if (mine === turn.current) setRefreshing(false);
        });
    },
    [fetchPlatformStats, toast],
  );
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      load(seen.current ? "quiet" : "first");
      seen.current = true;
    }, [load]),
  );

  return (
    <View className="flex-1 bg-background">
      <TopBar icon="platform-stats" title={STATS_TITLE}>
        <TopBarTitle>{STATS_TITLE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first")} />
      ) : !stats ? (
        <View className="px-[18px]">
          <RequestsSkeleton label="Se încarcă statisticile" />
        </View>
      ) : (
        <ScrollView
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { paddingHorizontal: 18, paddingBottom: insets.bottom + 24, gap: 12 }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
        >
          {stats.partial ? <PlatformNote tone="warning">{stats.partial}</PlatformNote> : null}
          {stats.sections.map((section) => (
            <AdminCard key={section.title} title={section.title}>
              <View className="flex-row flex-wrap" style={{ rowGap: 14 }}>
                {section.figures.map((figure) => (
                  <View key={figure.label} accessible accessibilityLabel={`${figure.label}: ${figure.value === "–" ? "număr necunoscut" : figure.value}${figure.hint ? `, ${figure.hint}` : ""}`} className="w-1/2 gap-[1px] pr-[10px]">
                    <Text className="font-mx tracking-[-0.55px] text-[22px] leading-[28px] text-foreground">{figure.value}</Text>
                    <Text className="font-ms text-[13px] leading-[18px] text-foreground">{figure.label}</Text>
                    {figure.hint ? <Text className="font-m dark:font-ms text-[12px] leading-[16px] text-muted-foreground">{figure.hint}</Text> : null}
                  </View>
                ))}
              </View>
            </AdminCard>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
