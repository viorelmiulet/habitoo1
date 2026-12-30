import { ToastLift } from "@/components/ui/Toast";
import { router } from "expo-router";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ArgusPlacePicker } from "@/components/app/ArgusPlacePicker";
import { Icon } from "@/components/app/Icon";
import { Pills } from "@/components/app/Pills";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import {
  activeArgusFilters,
  ARGUS_LISTED_BY,
  ARGUS_TRANSACTIONS,
  argusFilterProblem,
  type ArgusFilters,
  type ArgusPlaceKind,
  type ArgusPropertyType,
  NO_ARGUS_FILTERS,
  withArgusCity,
  withArgusCounty,
} from "@/lib/argus";
import { readable } from "@/lib/layout";
import { OWNER_ROOMS, toggleRoom } from "@/lib/owner-listings";
import { problemText, useStore } from "@/lib/store";
import { useChrome, useThemeColors } from "@/lib/theme";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-[8px]">
      <Text accessibilityRole="header" className="font-mb text-[13px] leading-[18px] text-muted-foreground">
        {title}
      </Text>
      {children}
    </View>
  );
}

function Range({ name, unit, min, max, onMin, onMax }: { name: string; unit?: string; min: string; max: string; onMin: (text: string) => void; onMax: (text: string) => void }) {
  const chrome = useChrome();
  const label = (edge: string) => `${name} ${edge}${unit ? ` (${unit})` : ""}`;
  return (
    <Section title={unit ? `${name} (${unit})` : name}>
      <View className="flex-row gap-[8px]">
        <Input value={min} onChangeText={onMin} placeholder="De la" placeholderTextColor={chrome.placeholder} accessibilityLabel={label("de la")} keyboardType="numbers-and-punctuation" className="min-h-[48px] min-w-0 flex-1 bg-card" />
        <Input value={max} onChangeText={onMax} placeholder="Până la" placeholderTextColor={chrome.placeholder} accessibilityLabel={label("până la")} keyboardType="numbers-and-punctuation" className="min-h-[48px] min-w-0 flex-1 bg-card" />
      </View>
    </Section>
  );
}

/** A row that opens one level of places. */
function PlaceRow({ label, value, disabled, hint, onPress }: { label: string; value: string; disabled?: boolean; hint?: string; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${disabled && hint ? hint : value}`}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={disabled ? { opacity: 0.5 } : undefined}
      className="min-h-[52px] flex-row items-center gap-[12px] rounded-[14px] bg-card px-[14px] py-[8px] active:opacity-70"
    >
      <View className="min-w-0 flex-1">
        <Text className="font-m dark:font-ms text-[12px] leading-[16px] text-muted-foreground">{label}</Text>
        <Text className="font-ms text-[15px] leading-[20px] text-foreground" numberOfLines={1}>
          {disabled && hint ? hint : value}
        </Text>
      </View>
      <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
    </Pressable>
  );
}

const PICKER_TITLES: Record<ArgusPlaceKind, string> = { counties: "Județ", cities: "Localitate", areas: "Zone" };

/** The filters of the Argus tab, as on the site. Nothing is asked of Argus until „Arată anunțurile”. */
export default function ArgusFiltersScreen() {
  const store = useStore();
  const { fetchArgusTypes } = store;
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<ArgusFilters>(store.argusFilters);
  const [picking, setPicking] = useState<ArgusPlaceKind | null>(null);
  const [types, setTypes] = useState<ArgusPropertyType[] | null>(null);
  const [typesProblem, setTypesProblem] = useState<string | null>(null);
  const patch = (next: Partial<ArgusFilters>) => setDraft((current) => ({ ...current, ...next }));
  const active = activeArgusFilters(draft);
  const problem = argusFilterProblem(draft);

  const loadTypes = useCallback(() => {
    setTypesProblem(null);
    fetchArgusTypes()
      .then(setTypes)
      .catch((error: unknown) => setTypesProblem(problemText(error, "Tipurile de proprietate nu au putut fi încărcate.")));
  }, [fetchArgusTypes]);
  useEffect(loadTypes, [loadTypes]);

  const apply = () => {
    if (problem) return;
    store.setArgusFilters(draft);
    router.back();
  };

  if (picking) {
    return (
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
        <View className="flex-row items-center gap-[4px] bg-background pl-[10px] pr-[20px]" style={{ paddingTop: insets.top + 10 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Înapoi la filtre" onPress={() => setPicking(null)} className="h-[44px] w-[44px] items-center justify-center rounded-full active:opacity-60">
            <Icon name="left" size={22} color={colors.foreground} weight={2.2} />
          </Pressable>
          <TopBarTitle>{PICKER_TITLES[picking]}</TopBarTitle>
        </View>
        {picking === "counties" ? (
          <ArgusPlacePicker kind="counties" value={draft.county ? [draft.county] : []} onChange={(places) => setDraft((d) => withArgusCounty(d, places[0] ?? null))} onDone={() => setPicking(null)} />
        ) : picking === "cities" ? (
          <ArgusPlacePicker kind="cities" {...(draft.county ? { countyId: draft.county.id } : {})} value={draft.city ? [draft.city] : []} onChange={(places) => setDraft((d) => withArgusCity(d, places[0] ?? null))} onDone={() => setPicking(null)} />
        ) : (
          <ArgusPlacePicker kind="areas" {...(draft.city ? { cityId: draft.city.id } : {})} value={draft.areas} onChange={(areas) => patch({ areas })} onDone={() => setPicking(null)} />
        )}
      </KeyboardAvoidingView>
    );
  }

  const areasValue = draft.areas.length === 0 ? "Toate zonele" : draft.areas.length === 1 ? (draft.areas[0]?.name ?? "") : `${draft.areas.length} zone alese`;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>{active > 0 ? `Filtre Argus · ${active}` : "Filtre Argus"}</TopBarTitle>
      </TopBar>
      <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 20 }]}>
        <Section title="Tranzacție">
          <Pills label="Tranzacție" options={ARGUS_TRANSACTIONS} isOn={(v) => draft.transaction === v} onToggle={(v) => patch({ transaction: draft.transaction === v ? null : v })} />
        </Section>
        <Section title="Anunțuri de la">
          <Pills label="Anunțuri de la" options={ARGUS_LISTED_BY} isOn={(v) => draft.listedBy === v} onToggle={(v) => patch({ listedBy: v })} />
        </Section>
        <Section title="Localizare">
          <PlaceRow label="Județ" value={draft.county?.name ?? "Toate județele"} onPress={() => setPicking("counties")} />
          <PlaceRow label="Localitate" value={draft.city?.name ?? "Toate localitățile"} disabled={!draft.county} hint="Alege întâi județul" onPress={() => setPicking("cities")} />
          <PlaceRow label="Zone" value={areasValue} disabled={!draft.city} hint="Alege întâi localitatea" onPress={() => setPicking("areas")} />
        </Section>
        <Section title="Tip proprietate">
          {typesProblem ? (
            <View className="gap-[8px] rounded-[14px] bg-card p-[14px]">
              <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[20px] text-foreground">
                {typesProblem}
              </Text>
              <Button variant="tinted" className="min-h-[44px]" onPress={loadTypes}>
                Reîncearcă
              </Button>
            </View>
          ) : types === null ? (
            <View accessibilityLabel="Se încarcă tipurile de proprietate" className="flex-row gap-[8px]">
              {[96, 72, 84].map((width) => (
                <View key={width} className="h-[44px] rounded-full bg-muted" style={{ width }} />
              ))}
            </View>
          ) : types.length === 0 ? (
            <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">Argus nu a trimis tipuri de proprietate.</Text>
          ) : (
            <Pills label="Tip proprietate" options={types.map((t) => ({ value: t.id, label: t.label }))} isOn={(v) => draft.propertyType?.id === v} onToggle={(v) => patch({ propertyType: draft.propertyType?.id === v ? null : (types.find((t) => t.id === v) ?? null) })} />
          )}
        </Section>
        <Section title="Camere">
          <Pills label="Camere" options={OWNER_ROOMS} isOn={(v) => draft.rooms.includes(v)} onToggle={(v) => patch({ rooms: toggleRoom(draft.rooms, v) })} />
        </Section>
        <Range name="Preț" unit="€" min={draft.priceMin} max={draft.priceMax} onMin={(priceMin) => patch({ priceMin })} onMax={(priceMax) => patch({ priceMax })} />
        <Range name="Suprafață utilă" unit="m²" min={draft.surfaceMin} max={draft.surfaceMax} onMin={(surfaceMin) => patch({ surfaceMin })} onMax={(surfaceMax) => patch({ surfaceMax })} />
      </ScrollView>
      <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[12px]" style={{ paddingBottom: insets.bottom + 12 }}>
        <ToastLift />
        {problem ? (
          <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
            {problem}
          </Text>
        ) : null}
        <View className="flex-row gap-[8px]">
          <Button variant="tinted" className="min-h-[52px] flex-1 px-[8px]" disabled={active === 0} accessibilityState={{ disabled: active === 0 }} style={active === 0 ? { opacity: 0.5 } : undefined} onPress={() => setDraft(NO_ARGUS_FILTERS)}>
            Șterge filtrele
          </Button>
          <Button className="min-h-[52px] flex-[1.25] px-[8px]" disabled={problem !== null} accessibilityState={{ disabled: problem !== null }} style={problem ? { opacity: 0.5 } : undefined} onPress={apply}>
            Arată anunțurile
          </Button>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
