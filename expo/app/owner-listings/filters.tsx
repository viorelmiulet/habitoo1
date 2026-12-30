import { ToastLift } from "@/components/ui/Toast";
import { router } from "expo-router";
import { type ReactNode, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/app/Icon";
import { OwnerPlacePicker } from "@/components/app/OwnerPlacePicker";
import { Pills } from "@/components/app/Pills";
import { SwitchPill } from "@/components/app/SwitchPill";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { readable } from "@/lib/layout";
import {
  activeOwnerFilters,
  clearOwnerFilters,
  OWNER_CATEGORIES,
  OWNER_DAYS,
  OWNER_ROOMS,
  OWNER_SORTS,
  OWNER_TRANSACTIONS,
  ownerFilterProblem,
  type OwnerFilters,
  placesSummary,
  toggleRoom,
  typedNumber,
} from "@/lib/owner-listings";
import { useStore } from "@/lib/store";
import { useChrome, useThemeColors } from "@/lib/theme";

/** A filter's name above its control. */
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

/** „De la” and „până la”, side by side. */
function Range({ name, unit, min, max, onMin, onMax, hint }: { name: string; unit?: string; min: string; max: string; onMin: (text: string) => void; onMax: (text: string) => void; hint?: string }) {
  const chrome = useChrome();
  const label = (edge: string) => `${name} ${edge}${unit ? ` (${unit})` : ""}`;
  return (
    <Section title={unit ? `${name} (${unit})` : name}>
      <View className="flex-row gap-[8px]">
        <Input value={min} onChangeText={onMin} placeholder="De la" placeholderTextColor={chrome.placeholder} accessibilityLabel={label("de la")} keyboardType="numbers-and-punctuation" className="min-h-[48px] min-w-0 flex-1 bg-card" />
        <Input value={max} onChangeText={onMax} placeholder="Până la" placeholderTextColor={chrome.placeholder} accessibilityLabel={label("până la")} keyboardType="numbers-and-punctuation" className="min-h-[48px] min-w-0 flex-1 bg-card" />
      </View>
      {hint ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{hint}</Text> : null}
    </Section>
  );
}

/** The filters of Anunțuri particulari, as on the site. Nothing changes in the list until „Arată anunțurile”. */
export default function OwnerFiltersScreen() {
  const store = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const chrome = useChrome();
  const [draft, setDraft] = useState<OwnerFilters>(store.ownerFilters);
  const [picking, setPicking] = useState(false);
  const patch = (next: Partial<OwnerFilters>) => setDraft((current) => ({ ...current, ...next }));
  const active = activeOwnerFilters(draft);
  const problem = ownerFilterProblem(draft);
  const hasYears = typedNumber(draft.yearMin) !== null || typedNumber(draft.yearMax) !== null;
  const sources = store.ownerSources;

  const apply = () => {
    if (problem) return;
    store.setOwnerFilters(draft);
    router.back();
  };

  if (picking) {
    return (
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
        <View className="flex-row items-center gap-[4px] bg-background pl-[10px] pr-[20px]" style={{ paddingTop: insets.top + 10 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Înapoi la filtre" onPress={() => setPicking(false)} className="h-[44px] w-[44px] items-center justify-center rounded-full active:opacity-60">
            <Icon name="left" size={22} color={colors.foreground} weight={2.2} />
          </Pressable>
          <TopBarTitle>Localități și zone</TopBarTitle>
        </View>
        <OwnerPlacePicker value={draft.places} onChange={(places) => patch({ places })} onDone={() => setPicking(false)} />
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>{active > 0 ? `Filtre · ${active}` : "Filtre"}</TopBarTitle>
      </TopBar>
      <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 20 }]}>
        <Section title="Tranzacție">
          <Pills label="Tranzacție" options={OWNER_TRANSACTIONS} isOn={(v) => draft.transaction === v} onToggle={(v) => patch({ transaction: draft.transaction === v ? null : v })} />
        </Section>
        <Section title="Categorie">
          <Pills label="Categorie" options={OWNER_CATEGORIES} isOn={(v) => draft.category === v} onToggle={(v) => patch({ category: draft.category === v ? null : v })} />
        </Section>
        <Section title="Localități și zone">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Localități și zone, ${placesSummary(draft.places)}`}
            onPress={() => setPicking(true)}
            className="min-h-[52px] flex-row items-center gap-[12px] rounded-[14px] bg-card px-[14px] py-[8px] active:opacity-70"
          >
            <Icon name="pin" size={20} color={colors.foreground} />
            <Text className="flex-1 font-ms text-[15px] leading-[20px] text-foreground" numberOfLines={2}>
              {placesSummary(draft.places)}
            </Text>
            <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
          </Pressable>
          {draft.places.length > 1 ? (
            <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={3}>
              {draft.places.map((p) => p.label.split(" — ")[0]).join(", ")}
            </Text>
          ) : null}
        </Section>
        <Section title="Camere">
          <Pills label="Camere" options={OWNER_ROOMS} isOn={(v) => draft.rooms.includes(v)} onToggle={(v) => patch({ rooms: toggleRoom(draft.rooms, v) })} />
        </Section>
        <Range name="Preț" min={draft.priceMin} max={draft.priceMax} onMin={(priceMin) => patch({ priceMin })} onMax={(priceMax) => patch({ priceMax })} />
        <Range name="Suprafață" unit="m²" min={draft.surfaceMin} max={draft.surfaceMax} onMin={(surfaceMin) => patch({ surfaceMin })} onMax={(surfaceMax) => patch({ surfaceMax })} />
        <Range name="Etaj" min={draft.floorMin} max={draft.floorMax} onMin={(floorMin) => patch({ floorMin })} onMax={(floorMax) => patch({ floorMax })} hint="Parterul este 0." />
        <View className="gap-[8px]">
          <Range name="An construcție" min={draft.yearMin} max={draft.yearMax} onMin={(yearMin) => patch({ yearMin })} onMax={(yearMax) => patch({ yearMax })} />
          {hasYears ? (
            <View className="min-h-[52px] flex-row items-center gap-[12px] rounded-[14px] bg-card px-[14px]">
              <Text className="flex-1 font-ms text-[15px] leading-[20px] text-foreground">Include anunțurile fără an</Text>
              <SwitchPill label="Include anunțurile fără an" value={draft.yearUnknown} onChange={(yearUnknown) => patch({ yearUnknown })} />
            </View>
          ) : null}
        </View>
        {sources.length > 0 ? (
          <Section title="Sursă">
            <Pills label="Sursă" options={sources} isOn={(v) => draft.source === v} onToggle={(v) => patch({ source: draft.source === v ? null : v })} />
          </Section>
        ) : null}
        <Section title="Vechime">
          <Pills label="Vechime" options={OWNER_DAYS} isOn={(v) => draft.days === v} onToggle={(v) => patch({ days: draft.days === v ? null : v })} />
        </Section>
        <Section title="ID anunț">
          <Input
            value={draft.externalId}
            onChangeText={(externalId) => patch({ externalId })}
            placeholder="ID-ul anunțului de la sursă"
            placeholderTextColor={chrome.placeholder}
            accessibilityLabel="ID anunț"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={200}
            className="min-h-[48px] bg-card"
          />
        </Section>
        <Section title="Sortare">
          <Pills label="Sortare" options={OWNER_SORTS} isOn={(v) => draft.sort === v} onToggle={(v) => patch({ sort: v })} />
        </Section>
      </ScrollView>
      <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[12px]" style={{ paddingBottom: insets.bottom + 12 }}>
        <ToastLift />
        {problem ? (
          <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
            {problem}
          </Text>
        ) : null}
        <View className="flex-row gap-[8px]">
          <Button variant="tinted" className="min-h-[52px] flex-1 px-[8px]" disabled={active === 0} accessibilityState={{ disabled: active === 0 }} style={active === 0 ? { opacity: 0.5 } : undefined} onPress={() => setDraft(clearOwnerFilters(draft))}>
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
