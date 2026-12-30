import { ToastLift } from "@/components/ui/Toast";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Empty } from "@/components/app/Empty";
import { Icon } from "@/components/app/Icon";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { SearchField } from "@/components/app/SearchField";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { type ArgusPlace, type ArgusPlaceKind, argusProblem } from "@/lib/argus";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

const NAMES: Record<ArgusPlaceKind, { search: string; empty: string; all: string }> = {
  counties: { search: "Caută județul", empty: "Niciun județ găsit", all: "Toate județele" },
  cities: { search: "Caută localitatea", empty: "Nicio localitate găsită", all: "Toate localitățile" },
  areas: { search: "Caută zona", empty: "Nicio zonă găsită", all: "Toate zonele" },
};

/**
 * One level of Argus's own places: the counties, the towns of a county or the areas of a town. A county or a town is
 * one choice; areas are several. As on the site, a town search is sent to Argus, the other two are narrowed here.
 */
export function ArgusPlacePicker({ kind, countyId, cityId, value, onChange, onDone }: { kind: ArgusPlaceKind; countyId?: number; cityId?: number; value: ArgusPlace[]; onChange: (places: ArgusPlace[]) => void; onDone: () => void }) {
  const { fetchArgusPlaces } = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const names = NAMES[kind];
  const many = kind === "areas";
  const [query, setQuery] = useState("");
  const [asked, setAsked] = useState("");
  const [places, setPlaces] = useState<ArgusPlace[] | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const turn = useRef(0);
  const remote = kind === "cities";

  useEffect(() => {
    const timer = setTimeout(() => setAsked(query.trim()), 350);
    return () => clearTimeout(timer);
  }, [query]);

  const sent = remote ? asked : "";
  const load = useCallback(() => {
    const mine = ++turn.current;
    setProblem(null);
    setPlaces(null);
    fetchArgusPlaces(kind, { ...(countyId !== undefined ? { countyId } : {}), ...(cityId !== undefined ? { cityId } : {}), ...(sent ? { q: sent } : {}) })
      .then((next) => {
        if (mine === turn.current) setPlaces(next);
      })
      .catch((error: unknown) => {
        if (mine === turn.current) setProblem(argusProblem(error, "list"));
      });
  }, [cityId, countyId, fetchArgusPlaces, kind, sent]);
  useEffect(load, [load]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return !places || remote || !q ? (places ?? []) : places.filter((p) => p.name.toLowerCase().includes(q));
  }, [places, query, remote]);

  const choose = (place: ArgusPlace) => {
    if (many) onChange(value.some((p) => p.id === place.id) ? value.filter((p) => p.id !== place.id) : [...value, place]);
    else {
      onChange([place]);
      onDone();
    }
  };

  return (
    <View className="flex-1">
      <View className="px-[20px] pb-[8px] pt-[4px]">
        <SearchField value={query} onChangeText={setQuery} placeholder={names.search} accessibilityLabel={names.search} />
      </View>
      {problem ? (
        <OwnerProblemView problem={{ ...problem, title: problem.title.startsWith("Anunțurile") ? "Lista nu a putut fi încărcată" : problem.title }} onRetry={load} />
      ) : !places ? (
        <SkeletonRows className="mt-[8px]" count={7} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(place) => String(place.id)}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 16 }]}
          ListHeaderComponent={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={names.all}
              onPress={() => {
                onChange([]);
                onDone();
              }}
              className="min-h-[52px] flex-row items-center gap-[12px] border-b border-border active:opacity-70"
            >
              <View className={cn("h-[28px] w-[28px] items-center justify-center rounded-full border", value.length === 0 ? "border-brass-text bg-primary" : "border-border bg-card")}>
                {value.length === 0 ? <Icon name="check" size={16} color={colors.primaryForeground} weight={2.6} /> : null}
              </View>
              <Text className="flex-1 font-ms text-[16px] leading-[22px] text-foreground">{names.all}</Text>
            </Pressable>
          }
          ListEmptyComponent={<Empty title={names.empty} description="Încearcă alt nume." />}
          renderItem={({ item, index }) => {
            const on = value.some((p) => p.id === item.id);
            return (
              <View>
                {index > 0 ? <View className="ml-[40px] h-[1px] bg-border" /> : null}
                <Pressable
                  accessibilityRole={many ? "checkbox" : "radio"}
                  accessibilityState={{ checked: on }}
                  aria-checked={on}
                  accessibilityLabel={item.name}
                  onPress={() => choose(item)}
                  className="min-h-[52px] flex-row items-center gap-[12px] py-[6px] active:opacity-70"
                >
                  <View className={cn("h-[28px] w-[28px] items-center justify-center rounded-full border", on ? "border-brass-text bg-primary" : "border-border bg-card")}>
                    {on ? <Icon name="check" size={16} color={colors.primaryForeground} weight={2.6} /> : null}
                  </View>
                  <Text className={cn("flex-1 text-[16px] leading-[22px] text-foreground", on ? "font-mb" : "font-ms")} numberOfLines={2}>
                    {item.name}
                  </Text>
                </Pressable>
              </View>
            );
          }}
        />
      )}
      {many ? (
        <View className="border-t border-border bg-background px-[20px] pt-[12px]" style={{ paddingBottom: insets.bottom + 12 }}>
          <ToastLift />
          <Button className="min-h-[52px]" onPress={onDone}>
            {value.length === 0 ? "Gata" : value.length === 1 ? "Gata · o zonă aleasă" : `Gata · ${value.length} zone alese`}
          </Button>
        </View>
      ) : null}
    </View>
  );
}
