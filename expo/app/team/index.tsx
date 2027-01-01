import { router, useFocusEffect } from "expo-router";
import { Rise, useRise } from "@/components/app/Rise";
import { useCallback, useMemo, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminSkeleton, MemberRow } from "@/components/app/AdminParts";
import { Choices } from "@/components/app/Choices";
import { CollabStatus } from "@/components/app/CollabParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { Kpi, KpiGrid, WebNote } from "@/components/app/ResultParts";
import { SearchField } from "@/components/app/SearchField";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { type Team, TEAM_INVITE, TEAM_SEARCH, TEAM_TITLE, teamShown } from "@/lib/admin";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { barWidth, resultTone } from "@/lib/results";
import { adminActionProblem, adminLoadProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { useHabiRoom } from "@/lib/habi-bubble-store";

/** Agenți: the agency's team as on the site, for its administrator: seats, who is active or invited, and the way to invite. */
export default function TeamScreen() {
  // The last row can be scrolled above Habi's bubble.
  const habiRoom = useHabiRoom();
  const rise = useRise();
  const { fetchTeam } = useStore();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const [team, setTeam] = useState<Team | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const turn = useRef(0);

  const load = useCallback(
    (mode: "first" | "refresh" | "quiet") => {
      const mine = ++turn.current;
      if (mode === "first") setProblem(null);
      else if (mode === "refresh") setRefreshing(true);
      fetchTeam()
        .then((answer) => {
          if (mine !== turn.current) return;
          setTeam(answer);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          if (mode === "refresh") toast.error(adminActionProblem(error, "Agenții nu au putut fi reîmprospătați."));
          else if (mode === "first") setProblem(adminLoadProblem(error, "team"));
        })
        .finally(() => {
          if (mine === turn.current) setRefreshing(false);
        });
    },
    [fetchTeam, toast],
  );
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      load(seen.current ? "quiet" : "first");
      seen.current = true;
    }, [load]),
  );

  const shown = useMemo(() => (team ? teamShown(team.members, filter, query) : []), [team, filter, query]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar icon="team" title={TEAM_TITLE}>
        <TopBarTitle>{TEAM_TITLE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first")} />
      ) : (
        <>
          <FlatList
            data={shown}
            keyExtractor={(member) => member.id}
            keyboardShouldPersistTaps="handled"
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 + habiRoom }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
            ListHeaderComponent={
              team ? (
                <View className="gap-[12px] pb-[14px]">
                  <View className="gap-[10px] rounded-[20px] bg-card p-[16px]">
                    <View className="flex-row items-start justify-between gap-[10px]">
                      <View className="min-w-0 flex-1">
                        <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{team.planLine}</Text>
                        <Text className="font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-foreground">{team.seatsLine}</Text>
                      </View>
                      <CollabStatus label={team.seatsBadge.label} tone={resultTone(team.seatsBadge.tone)} />
                    </View>
                    {team.seatShare !== null ? (
                      <View accessible={false} className="h-[8px] overflow-hidden rounded-full bg-muted">
                        <View className="h-[8px] rounded-full bg-brass-text" style={{ width: `${barWidth(team.seatShare * 100)}%` }} />
                      </View>
                    ) : null}
                    {team.upgradeHint ? <Text className="font-m text-[14px] leading-[20px] text-foreground">{team.upgradeHint}</Text> : null}
                  </View>
                  <KpiGrid>
                    {team.stats.map((stat) => (
                      <Kpi key={stat.label} label={stat.label} value={stat.value} half />
                    ))}
                  </KpiGrid>
                  <SearchField value={query} onChangeText={setQuery} placeholder={TEAM_SEARCH} accessibilityLabel="Caută agenți" />
                  <Choices label="Filtrează agenții" options={team.filters.map((f) => ({ value: f.key, label: `${f.label} ${f.count}` }))} value={filter} onChange={setFilter} />
                </View>
              ) : undefined
            }
            ListEmptyComponent={
              !team ? (
                <AdminSkeleton label="Se încarcă agenții" />
              ) : (
                <Text className="py-[24px] text-center font-m text-[15px] leading-[21px] text-muted-foreground">{team.members.length === 0 ? team.empty : team.emptyFilter}</Text>
              )
            }
            ItemSeparatorComponent={Gap}
            ListFooterComponent={
              team && shown.length > 0 ? (
                <View className="pt-[16px]">
                  <WebNote>{team.webNote}</WebNote>
                </View>
              ) : undefined
            }
            renderItem={({ item, index }) => (
            <Rise by={rise} index={index}>
              <MemberRow member={item} onPress={() => router.push({ pathname: "/team/[id]", params: { id: item.id } })} />
            </Rise>
          )}
          />
          {team ? (
            <View className="border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
              <ToastLift />
              <Button className="min-h-[52px]" disabled={!team.canInvite} onPress={() => router.push("/team/invite")}>
                {TEAM_INVITE}
              </Button>
            </View>
          ) : null}
        </>
      )}
    </KeyboardAvoidingView>
  );
}

function Gap() {
  return <View className="h-[12px]" />;
}
