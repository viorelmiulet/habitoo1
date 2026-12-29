import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Empty } from "@/components/app/Empty";
import { Icon } from "@/components/app/Icon";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { PlatformStatus, RequestsSkeleton } from "@/components/app/PlatformParts";
import { Rise, useRise } from "@/components/app/Rise";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { type PlatformRegistrationRow, type PlatformRegistrations, REGISTRATIONS_TITLE } from "@/lib/platform";
import { platformLoadProblem, problemText, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

/** Cereri de înscriere: the agencies waiting for an answer, newest first, each with what ANAF says about the company. */
export default function RegistrationsScreen() {
  const rise = useRise();
  const { fetchPlatformRegistrations } = useStore();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const [list, setList] = useState<PlatformRegistrations | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const turn = useRef(0);

  const load = useCallback(
    (mode: "first" | "refresh" | "quiet") => {
      const mine = ++turn.current;
      if (mode === "first") setProblem(null);
      else if (mode === "refresh") setRefreshing(true);
      fetchPlatformRegistrations()
        .then((answer) => {
          if (mine !== turn.current) return;
          setList(answer);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          if (mode === "refresh") toast.show({ message: problemText(error, "Cererile nu au putut fi reîmprospătate.") });
          else if (mode === "first") setProblem(platformLoadProblem(error, "requests"));
        })
        .finally(() => {
          if (mine === turn.current) setRefreshing(false);
        });
    },
    [fetchPlatformRegistrations, toast],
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
      <TopBar icon="platform-registrations" title={REGISTRATIONS_TITLE}>
        <TopBarTitle>{REGISTRATIONS_TITLE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first")} />
      ) : (
        <FlatList
          data={list?.requests ?? []}
          keyExtractor={(request) => request.id}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 18, paddingBottom: insets.bottom + 24 }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
          ListEmptyComponent={!list ? <RequestsSkeleton label="Se încarcă cererile de înscriere" /> : <Empty title={list.empty.title} description={list.empty.description} />}
          ItemSeparatorComponent={Gap}
          renderItem={({ item, index }) => (
            <Rise by={rise} index={index}>
              <RegistrationCard request={item} onPress={() => router.push({ pathname: "/platform/registrations/[id]", params: { id: item.id } })} />
            </Rise>
          )}
        />
      )}
    </View>
  );
}

function RegistrationCard({ request, onPress }: { request: PlatformRegistrationRow; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${request.agencyName}. ${request.contact}. ${request.requested}. ${request.anaf ?? "Fără verificare ANAF"}`}
      onPress={onPress}
      className="gap-[8px] rounded-[20px] bg-card p-[16px] active:opacity-80"
    >
      <View className="flex-row items-start gap-[10px]">
        <Text className="flex-1 font-mx text-[17px] leading-[23px] text-foreground">{request.agencyName}</Text>
        <View className="min-h-[23px] justify-center">
          <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
        </View>
      </View>
      {request.anafWarning ? <PlatformStatus label="Inactivă fiscal" tone="waiting" /> : null}
      <View className="gap-[2px]">
        <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{request.company}</Text>
        <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{request.anaf ?? "ANAF: fără verificare salvată"}</Text>
      </View>
      <Text className="font-ms text-[14px] leading-[20px] text-foreground">
        {request.contact} · {request.requested}
      </Text>
    </Pressable>
  );
}

function Gap() {
  return <View className="h-[12px]" />;
}
