import { ToastLift } from "@/components/ui/Toast";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Empty } from "@/components/app/Empty";
import { Icon } from "@/components/app/Icon";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { SearchField } from "@/components/app/SearchField";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { readable } from "@/lib/layout";
import { type OwnerPlace, type OwnerProblem, type PickedPlace, togglePlace } from "@/lib/owner-listings";
import { ownerLoadProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * „Localități și zone”, as on the site: county, then sector or town, then neighbourhood, each with its number of
 * listings. A row's tick chooses it; its chevron opens what is under it. Several places, from any level, can be chosen.
 */
export function OwnerPlacePicker({ value, onChange, onDone }: { value: PickedPlace[]; onChange: (places: PickedPlace[]) => void; onDone: () => void }) {
  const { fetchOwnerPlaces } = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [trail, setTrail] = useState<OwnerPlace[]>([]);
  const [query, setQuery] = useState("");
  const [asked, setAsked] = useState("");
  const [places, setPlaces] = useState<OwnerPlace[] | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const turn = useRef(0);
  const parent = trail[trail.length - 1];

  // The search waits for a pause in typing, as the lead search does.
  useEffect(() => {
    const timer = setTimeout(() => setAsked(query.trim()), 350);
    return () => clearTimeout(timer);
  }, [query]);

  const searching = asked.length >= 2;
  const load = useCallback(() => {
    const mine = ++turn.current;
    setProblem(null);
    setPlaces(null);
    fetchOwnerPlaces(searching ? { q: asked } : parent ? { parent: parent.token } : {})
      .then((next) => {
        if (mine === turn.current) setPlaces(next);
      })
      .catch((error: unknown) => {
        if (mine === turn.current) setProblem(ownerLoadProblem(error, "list"));
      });
  }, [asked, fetchOwnerPlaces, parent, searching]);

  useEffect(load, [load]);

  return (
    <View className="flex-1">
      <View className="gap-[8px] px-[20px] pb-[8px] pt-[4px]">
        <SearchField value={query} onChangeText={setQuery} placeholder="Caută județ, localitate sau cartier" accessibilityLabel="Caută județ, localitate sau cartier" />
        {!searching && parent ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Înapoi de la ${parent.label}`} onPress={() => setTrail((t) => t.slice(0, -1))} className="min-h-[44px] flex-row items-center gap-[6px] active:opacity-60">
            <Icon name="left" size={18} color={colors.foreground} weight={2.2} />
            <Text className="flex-1 font-mb text-[15px] leading-[20px] text-foreground" numberOfLines={1}>
              {parent.path}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {problem ? (
        <OwnerProblemView problem={{ ...problem, title: problem.kind === "server" ? "Localitățile nu au putut fi încărcate" : problem.title, message: problem.kind === "server" ? "Încearcă din nou peste câteva momente." : problem.message }} onRetry={load} />
      ) : !places ? (
        <SkeletonRows className="mt-[8px]" count={7} />
      ) : (
        <FlatList
          data={places}
          keyExtractor={(place) => place.token}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 16 }]}
          ListEmptyComponent={<Empty title={searching ? "Niciun loc găsit" : "Nimic mai jos de aici"} description={searching ? "Încearcă alt nume." : "Poți alege locul de pe nivelul de mai sus."} />}
          renderItem={({ item, index }) => {
            const on = value.some((p) => p.token === item.token);
            return (
              <View>
                {index > 0 ? <View className="ml-[40px] h-[1px] bg-border" /> : null}
                <View className="min-h-[56px] flex-row items-center">
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    aria-checked={on}
                    accessibilityLabel={`${searching ? item.path : item.label}, ${item.count} ${item.count === 1 ? "anunț" : "anunțuri"}`}
                    onPress={() => onChange(togglePlace(value, item))}
                    className="min-h-[56px] flex-1 flex-row items-center gap-[12px] py-[6px] active:opacity-70"
                  >
                    <View className={cn("h-[28px] w-[28px] items-center justify-center rounded-full border", on ? "border-brass-text bg-primary" : "border-border bg-card")}>
                      {on ? <Icon name="check" size={16} color={colors.primaryForeground} weight={2.6} /> : null}
                    </View>
                    <View className="min-w-0 flex-1">
                      <Text className={cn("text-[16px] leading-[22px] text-foreground", on ? "font-mb" : "font-ms")} numberOfLines={2}>
                        {searching ? item.path : item.label}
                      </Text>
                    </View>
                    <Text className="font-m text-[14px] leading-[19px] text-muted-foreground">{item.count}</Text>
                  </Pressable>
                  {item.hasChildren && !searching ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Deschide ${item.label}`}
                      onPress={() => setTrail((t) => [...t, item])}
                      className="h-[56px] w-[44px] items-center justify-center active:opacity-60"
                    >
                      <Icon name="right" size={18} color={colors.mutedForeground} weight={2} />
                    </Pressable>
                  ) : (
                    <View className="w-[44px]" />
                  )}
                </View>
              </View>
            );
          }}
        />
      )}
      <View className="border-t border-border bg-background px-[20px] pt-[12px]" style={{ paddingBottom: insets.bottom + 12 }}>
        <ToastLift />
        <Button className="min-h-[52px]" onPress={onDone}>
          {value.length === 0 ? "Gata" : value.length === 1 ? "Gata · un loc ales" : `Gata · ${value.length} locuri alese`}
        </Button>
      </View>
    </View>
  );
}
