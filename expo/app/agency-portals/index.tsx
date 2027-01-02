import { router, Stack, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Empty } from "@/components/app/Empty";
import { LoadError } from "@/components/app/LoadError";
import { PortalRow } from "@/components/app/PortalHubParts";
import { PortalSearchEmpty, PortalSearchField } from "@/components/app/PortalSearch";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Text } from "@/components/ui/Text";
import { useHabiRoom } from "@/lib/habi-bubble-store";
import { readable } from "@/lib/layout";
import { type HubList, PORTALS_TITLE } from "@/lib/portal-hub";
import { searchPortals } from "@/lib/portal-search";
import { problemText, useStore } from "@/lib/store";
import { space } from "@/lib/theme";

/** Setări → Portaluri for the agency's administrator: every portal with its logo and state; a tap opens its page. */
export default function AgencyPortalsScreen() {
  const { fetchAgencyPortals } = useStore();
  const insets = useSafeAreaInsets();
  const habiRoom = useHabiRoom();
  const [list, setList] = useState<HubList | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const load = useCallback(() => {
    setFailed(null);
    fetchAgencyPortals()
      .then(setList)
      .catch((error: unknown) => setFailed(problemText(error, "Portalurile nu s-au încărcat. Încearcă din nou.")));
  }, [fetchAgencyPortals]);
  // Read again at every return: a portal activated on its page shows its new state here.
  useFocusEffect(load);

  const portals = list?.portals ?? [];
  const search = searchPortals(portals, query);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <Stack.Screen options={{ title: PORTALS_TITLE }} />
      {failed && !list ? (
        <LoadError message={failed} onRetry={load} />
      ) : !list ? (
        <SkeletonRows className="mt-inset" count={6} />
      ) : (
        <FlatList
          data={search.visible}
          keyExtractor={(portal) => portal.id}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group + habiRoom, flexGrow: 1 }]}
          ListHeaderComponent={
            <View className="gap-item pb-item">
              <Text variant="caption" className="text-[15px] leading-[20px]">
                {list.intro}
              </Text>
              {search.shown ? <PortalSearchField value={query} onChange={setQuery} /> : null}
            </View>
          }
          ListEmptyComponent={search.empty ? <PortalSearchEmpty onReset={() => setQuery("")} /> : <Empty title="Niciun portal" description="Portalurile disponibile pentru agenție apar aici." action={{ label: "Reîncarcă", onPress: load }} />}
          ItemSeparatorComponent={Separator}
          renderItem={({ item }) => <PortalRow name={item.name} logos={item.logos} stateLabel={item.stateLabel} stateTone={item.stateTone} hint={item.hint} onPress={() => router.push({ pathname: "/agency-portals/[id]", params: { id: item.id } })} />}
        />
      )}
    </KeyboardAvoidingView>
  );
}

function Separator() {
  return <View className="h-[8px]" />;
}
