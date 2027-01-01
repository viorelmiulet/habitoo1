import { router, useFocusEffect } from "expo-router";
import { Rise, useRise } from "@/components/app/Rise";
import { useCallback, useRef, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Empty } from "@/components/app/Empty";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { GoalCard, Kpi, KpiGrid, ResultSkeleton, WebNote } from "@/components/app/ResultParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { GOAL_ADD, type Goals, GOALS_TITLE } from "@/lib/results";
import { ownerActionProblem, resultsLoadProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { useHabiRoom } from "@/lib/habi-bubble-store";

/** Obiective: the monthly targets the agent sees on the site, with the progress the CRM computed from real data. */
export default function GoalsScreen() {
  // The last row can be scrolled above Habi's bubble.
  const habiRoom = useHabiRoom();
  const rise = useRise();
  const { fetchGoals } = useStore();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const [goals, setGoals] = useState<Goals | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const turn = useRef(0);

  const load = useCallback(
    (mode: "first" | "refresh" | "quiet") => {
      const mine = ++turn.current;
      if (mode === "first") setProblem(null);
      else if (mode === "refresh") setRefreshing(true);
      fetchGoals()
        .then((answer) => {
          if (mine !== turn.current) return;
          setGoals(answer);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          if (mode === "refresh") toast.error(ownerActionProblem(error, "Obiectivele nu au putut fi reîmprospătate."));
          else if (mode === "first") setProblem(resultsLoadProblem(error, "goals"));
        })
        .finally(() => {
          if (mine === turn.current) setRefreshing(false);
        });
    },
    [fetchGoals, toast],
  );
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      load(seen.current ? "quiet" : "first");
      seen.current = true;
    }, [load]),
  );

  const add = () => router.push("/goals/edit");

  return (
    <View className="flex-1 bg-background">
      <TopBar icon="goals" title={GOALS_TITLE}>
        <TopBarTitle>{GOALS_TITLE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first")} />
      ) : (
        <>
          <FlatList
            data={goals?.periods ?? []}
            keyExtractor={(period) => period.period}
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: (goals?.canManage ? 24 : insets.bottom + 24) + habiRoom }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
            ListHeaderComponent={
              goals ? (
                <View className="gap-[12px] pb-[14px]">
                  <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{goals.description}</Text>
                  {goals.summary.length > 0 ? (
                    <KpiGrid>
                      {goals.summary.map((item) => (
                        <Kpi key={item.label} label={item.label} value={item.value} tone={item.tone} half />
                      ))}
                    </KpiGrid>
                  ) : null}
                </View>
              ) : undefined
            }
            ListEmptyComponent={
              !goals ? (
                <ResultSkeleton label="Se încarcă obiectivele" />
              ) : (
                <Empty title={goals.empty?.title ?? "Niciun obiectiv definit"} description={goals.empty?.description ?? ""} action={goals.canManage ? { label: GOAL_ADD, onPress: add } : { label: "Reîncarcă", onPress: () => load("first") }} />
              )
            }
            ItemSeparatorComponent={Gap}
            ListFooterComponent={
              goals && goals.periods.length > 0 && goals.canManage ? (
                <View className="pt-[16px]">
                  <WebNote>{goals.webNote}</WebNote>
                </View>
              ) : undefined
            }
            renderItem={({ item, index }) => (
          <Rise by={rise} index={index}>
            {(
              <View className="gap-[10px]">
                <View className="flex-row items-baseline justify-between gap-[8px]">
                  <Text accessibilityRole="header" className="flex-1 font-mb text-[16px] leading-[22px] text-foreground">
                    {item.label}
                  </Text>
                  <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{item.count}</Text>
                </View>
                {item.goals.map((goal) => (
                  <GoalCard key={goal.id} goal={goal} onPress={goals?.canManage ? () => router.push({ pathname: "/goals/edit", params: { id: goal.id } }) : undefined} />
                ))}
              </View>
            )}
          </Rise>
        )}
          />
          {goals?.canManage ? (
            <View className="border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
              <ToastLift />
              <Button className="min-h-[52px]" onPress={add}>
                {GOAL_ADD}
              </Button>
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

function Gap() {
  return <View className="h-[18px]" />;
}
