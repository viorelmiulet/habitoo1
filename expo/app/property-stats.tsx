import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Empty } from "@/components/app/Empty";
import { LoadError } from "@/components/app/LoadError";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Text } from "@/components/ui/Text";
import type { GetMobilePropertyPortalStatsOutput } from "@/lib/api.gen";
import { useHabiRoom } from "@/lib/habi-bubble-store";
import { readable } from "@/lib/layout";
import { problemText, useStore } from "@/lib/store";
import { space } from "@/lib/theme";

/** Views, contacts and favourites per portal over the last 30 days, as the CRM counted them. */
export default function PropertyStatsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { fetchPropertyStats } = useStore();
  const insets = useSafeAreaInsets();
  const habiRoom = useHabiRoom();
  const [stats, setStats] = useState<GetMobilePropertyPortalStatsOutput | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const load = useCallback(() => {
    setFailed(null);
    fetchPropertyStats(id)
      .then(setStats)
      .catch((error: unknown) => setFailed(problemText(error, "Statisticile nu au putut fi citite.")));
  }, [fetchPropertyStats, id]);
  useEffect(load, [load]);

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: "Statistici portaluri" }} />
      {failed ? (
        <LoadError message={failed} onRetry={load} />
      ) : !stats ? (
        <SkeletonRows className="mt-inset" count={4} />
      ) : (
        <FlatList
          data={stats.portals}
          keyExtractor={(portal) => portal.id}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group + habiRoom }]}
          ListHeaderComponent={stats.portals.length > 0 ? <Text variant="caption" className="pb-item text-[15px] leading-[20px]">{stats.period}</Text> : undefined}
          ListEmptyComponent={<Empty title={stats.empty} description="Cifrele apar după ce portalurile trimit statistici pentru acest anunț." />}
          ItemSeparatorComponent={Separator}
          renderItem={({ item }) => (
            <View className="rounded-card bg-card p-inset" accessibilityLabel={`${item.name}: ${item.figures.map((f) => `${f.label} ${f.value}`).join(", ")}`}>
              <Text className="font-mb text-[17px] leading-[22px]">{item.name}</Text>
              <View className="mt-item flex-row">
                {item.figures.map((figure) => (
                  <View key={figure.label} className="flex-1">
                    <Text className="font-mx text-[24px] leading-[30px] tracking-[-0.6px]" style={{ fontVariant: ["tabular-nums"] }}>
                      {String(figure.value)}
                    </Text>
                    <Text variant="caption">{figure.label}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}

function Separator() {
  return <View className="h-[8px]" />;
}
