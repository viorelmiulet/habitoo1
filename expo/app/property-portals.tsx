import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Linking, RefreshControl, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LoadError } from "@/components/app/LoadError";
import { SkeletonRows } from "@/components/app/Skeleton";
import { EmptyState } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { success, tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { type Portal, portalChecks, portalLock, portalStateLabel, portalTone, type PropertyPortals, publishSummary } from "@/lib/listing";
import { problemText, useStore } from "@/lib/store";
import { space, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

const TONE_CLASS = { good: "text-primary", waiting: "text-foreground", bad: "text-destructive", quiet: "text-muted-foreground" } as const;

/** The site's Publicare tab: tick the portals, then "Publică" sends the listing to them in the background. */
export default function PropertyPortalsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { fetchPropertyPortals } = store;

  const [data, setData] = useState<PropertyPortals | null>(null);
  const [loadProblem, setLoadProblem] = useState<string | null>(null);
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  const [refused, setRefused] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    (quiet: boolean) => {
      if (!quiet) setLoadProblem(null);
      return fetchPropertyPortals(id)
        .then((answer) => {
          setData(answer);
          setLoadProblem(null);
        })
        .catch((error: unknown) => {
          if (!quiet) setLoadProblem(problemText(error, "Portalurile nu au putut fi încărcate."));
        });
    },
    [id, fetchPropertyPortals],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const portals = data?.portals ?? [];
  const checks = portalChecks(portals, changed);
  const anyTicked = checks.some((check) => check.enabled);
  const anyChange = portals.some((portal) => changed[portal.id] !== undefined && changed[portal.id] !== portal.selected);
  const stopped = anyTicked ? (data?.blocked ?? data?.missing ?? null) : null;

  const publish = () => {
    if (sending || !data) return;
    setSending(true);
    setProblem(null);
    setRefused([]);
    store
      .publishProperty(id, checks)
      .then(async (results) => {
        const summary = publishSummary(results);
        setRefused(summary.refused);
        setChanged({});
        if (results.some((result) => result.queued)) success();
        toast.show({ message: summary.message });
        await load(true);
      })
      .catch((error: unknown) => setProblem(problemText(error, "Anunțul nu a putut fi trimis. Verifică internetul și încearcă din nou.")))
      .finally(() => setSending(false));
  };

  const row = (portal: Portal, index: number) => {
    const ticked = changed[portal.id] ?? portal.selected;
    const lock = portalLock(portal);
    const tone = portalTone(portal.state);
    return (
      <View className={cn("bg-card px-inset py-item", index === 0 ? "rounded-t-card" : "", index === portals.length - 1 ? "rounded-b-card" : "")}>
        {index > 0 ? <View className="-mt-item mb-item h-hairline bg-border" /> : null}
        <View className="min-h-[44px] flex-row items-center gap-item">
          <View className="flex-1">
            <Text className="font-mb text-[17px] leading-[22px]">{portal.name}</Text>
            <Text className={cn("font-ms text-[15px] leading-[20px]", TONE_CLASS[tone])}>{portalStateLabel(portal.state)}</Text>
          </View>
          <Switch
            accessibilityLabel={`Publică pe ${portal.name}`}
            value={ticked}
            disabled={sending || (lock !== null && !ticked)}
            trackColor={{ true: colors.primary }}
            onValueChange={(value) => {
              tick();
              setChanged((before) => ({ ...before, [portal.id]: value }));
              setProblem(null);
            }}
          />
        </View>
        {lock && !ticked ? <Text variant="caption" className="mt-inline text-[15px] leading-[20px]">{lock}</Text> : null}
        {portal.error ? <Text className="mt-inline font-m text-[15px] leading-[20px] text-destructive">{portal.error}</Text> : null}
        {portal.warning && !portal.error ? <Text variant="caption" className="mt-inline text-[15px] leading-[20px]">{portal.warning}</Text> : null}
        {portal.publicUrl ? (
          <Button variant="ghost" className="mt-inline min-h-[44px] self-start px-0" onPress={() => void Linking.openURL(portal.publicUrl ?? "").catch(() => undefined)}>
            Vezi anunțul pe portal
          </Button>
        ) : null}
      </View>
    );
  };

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: "Publicare" }} />
      <FlatList
        data={portals}
        keyExtractor={(portal) => portal.id}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load(true).finally(() => setRefreshing(false));
            }}
          />
        }
        contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group, flexGrow: 1 }]}
        ListHeaderComponent={
          <View className="gap-item pb-item">
            {data && portals.length > 0 ? <Text variant="caption" className="text-[15px] leading-[20px]">Bifează portalurile, apoi apasă „Publică”. Un portal debifat retrage anunțul de acolo.</Text> : null}
            {loadProblem ? (
              <View className="-mx-margin">
                <LoadError message={loadProblem} onRetry={() => void load(false)} />
              </View>
            ) : null}
            {!data && !loadProblem ? <SkeletonRows count={4} /> : undefined}
          </View>
        }
        ListEmptyComponent={
          data ? <EmptyState title="Niciun portal activat" description="Portalurile agenției se activează și se conectează din Setări, pe site. Apoi apar aici." /> : undefined
        }
        renderItem={({ item, index }) => row(item, index)}
        ListFooterComponent={
          data && portals.length > 0 ? (
            <View className="gap-item pt-inset">
              {stopped ? <Text className="font-m text-[15px] leading-[20px] text-destructive">{stopped}</Text> : null}
              {problem ? <Text className="font-m text-[15px] leading-[20px] text-destructive">{problem}</Text> : null}
              {refused.map((message) => (
                <Text key={message} className="font-m text-[15px] leading-[20px] text-destructive">
                  {message}
                </Text>
              ))}
              <Button className="min-h-[52px]" onPress={publish} disabled={sending || stopped !== null || (!anyTicked && !anyChange)}>
                {sending ? "Se trimite…" : anyTicked ? "Publică" : "Retrage de pe portaluri"}
              </Button>
              <Text variant="caption" className="text-center">
                Trimiterea continuă în fundal. Trage în jos ca să vezi starea nouă.
              </Text>
            </View>
          ) : undefined
        }
      />
    </View>
  );
}
