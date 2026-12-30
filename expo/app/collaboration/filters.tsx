import { ToastLift } from "@/components/ui/Toast";
import { router } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PickList } from "@/components/app/CollabParts";
import { Icon, type IconName } from "@/components/app/Icon";
import { Pills } from "@/components/app/Pills";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { activeCollabFilters, clearCollabFilters, type CollabFilters, collabFilterProblem, collabPlacesSummary, searchCollabPlaces } from "@/lib/collaboration";
import { readable } from "@/lib/layout";
import { useStore } from "@/lib/store";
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

/** A filter chosen on a screen of its own: what is chosen now, and a chevron. */
function PickRow({ icon, name, value, onPress }: { icon: IconName; name: string; value: string; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${value}`} onPress={onPress} className="min-h-[52px] flex-row items-center gap-[12px] rounded-[14px] bg-card px-[14px] py-[8px] active:opacity-70">
      <Icon name={icon} size={20} color={colors.foreground} />
      <Text className="flex-1 font-ms text-[15px] leading-[20px] text-foreground" numberOfLines={2}>
        {value}
      </Text>
      <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
    </Pressable>
  );
}

const key = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** The filters of the partner offers, the site's own. Nothing changes in the list until „Arată ofertele”. */
export default function CollaborationFiltersScreen() {
  const store = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const chrome = useChrome();
  const { collabOverview: overview, fetchCollaboration } = store;
  const [draft, setDraft] = useState<CollabFilters>(store.collabFilters);
  const [picking, setPicking] = useState<"places" | "agency" | null>(null);
  const patch = (next: Partial<CollabFilters>) => setDraft((current) => ({ ...current, ...next }));
  const active = activeCollabFilters(draft);
  const problem = collabFilterProblem(draft);

  // Opened before the lists answered: the choices are asked for here.
  useEffect(() => {
    if (!overview) fetchCollaboration().catch(() => undefined);
  }, [overview, fetchCollaboration]);

  const apply = () => {
    if (problem) return;
    store.setCollabFilters(draft);
    router.back();
  };

  if (picking) {
    const places = overview?.places ?? [];
    const agencies = (overview?.agencies ?? []).map((a) => ({ value: a.id, label: a.name }));
    return (
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
        <View className="flex-row items-center gap-[4px] bg-background pl-[10px] pr-[20px]" style={{ paddingTop: insets.top + 10 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Înapoi la filtre" onPress={() => setPicking(null)} className="h-[44px] w-[44px] items-center justify-center rounded-full active:opacity-60">
            <Icon name="left" size={22} color={colors.foreground} weight={2.2} />
          </Pressable>
          <TopBarTitle>{picking === "places" ? "Localități și zone" : "Agenție"}</TopBarTitle>
        </View>
        {picking === "places" ? (
          <PickList
            options={places.map((p) => ({ value: p.value, label: p.label, note: String(p.count) }))}
            search={(q) => searchCollabPlaces(places, q).map((p) => ({ value: p.value, label: p.label, note: String(p.count) }))}
            isOn={(option) => draft.places.some((p) => p.value === option.value)}
            onToggle={(option) => patch({ places: draft.places.some((p) => p.value === option.value) ? draft.places.filter((p) => p.value !== option.value) : [...draft.places, { value: option.value, label: option.label }].slice(0, 30) })}
            onDone={() => setPicking(null)}
            placeholder="Caută județ, localitate sau zonă"
            empty="Niciun loc cu oferte nu se potrivește."
          />
        ) : (
          <PickList
            options={agencies}
            search={(q) => agencies.filter((a) => key(a.label).includes(key(q.trim())))}
            isOn={(option) => draft.agency?.id === option.value}
            onToggle={(option) => {
              patch({ agency: draft.agency?.id === option.value ? null : { id: option.value, name: option.label } });
              setPicking(null);
            }}
            onDone={() => setPicking(null)}
            placeholder="Caută o agenție"
            empty="Nicio agenție cu oferte nu se potrivește."
          />
        )}
      </KeyboardAvoidingView>
    );
  }

  const transactions = (overview?.transactions ?? []).filter((t) => t.value === "sale" || t.value === "rent");
  const number = (name: string, value: string, set: (text: string) => void, placeholder: string) => (
    <Input value={value} onChangeText={set} placeholder={placeholder} placeholderTextColor={chrome.placeholder} accessibilityLabel={name} keyboardType="number-pad" className="min-h-[48px] min-w-0 flex-1 bg-card" />
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>{active > 0 ? `Filtre · ${active}` : "Filtre"}</TopBarTitle>
      </TopBar>
      <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 20 }]}>
        {transactions.length > 0 ? (
          <Section title="Tranzacție">
            <Pills label="Tranzacție" options={transactions} isOn={(v) => draft.transaction === v} onToggle={(v) => patch({ transaction: draft.transaction === v ? null : (v as "sale" | "rent") })} />
          </Section>
        ) : null}
        {overview && overview.types.length > 0 ? (
          <Section title="Tip">
            <Pills label="Tip" options={overview.types} isOn={(v) => draft.propertyType === v} onToggle={(v) => patch({ propertyType: draft.propertyType === v ? null : v })} />
          </Section>
        ) : null}
        <Section title="Localități și zone">
          <PickRow icon="pin" name="Localități și zone" value={collabPlacesSummary(draft.places)} onPress={() => setPicking("places")} />
          {draft.places.length > 1 ? (
            <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={3}>
              {draft.places.map((p) => p.label.split(" — ")[0]).join(", ")}
            </Text>
          ) : null}
        </Section>
        <Section title="Preț">
          <View className="flex-row gap-[8px]">
            {number("Preț minim", draft.priceMin, (priceMin) => patch({ priceMin }), "Minim")}
            {number("Preț maxim", draft.priceMax, (priceMax) => patch({ priceMax }), "Maxim")}
          </View>
        </Section>
        <View className="flex-row gap-[8px]">
          <View className="min-w-0 flex-1">
            <Section title="Camere (minim)">{number("Camere, minim", draft.roomsMin, (roomsMin) => patch({ roomsMin }), "Oricâte")}</Section>
          </View>
          <View className="min-w-0 flex-1">
            <Section title="Suprafață min. (m²)">{number("Suprafață minimă, metri pătrați", draft.surfaceMin, (surfaceMin) => patch({ surfaceMin }), "Oricât")}</Section>
          </View>
        </View>
        <Section title="Agenție">
          <PickRow icon="building" name="Agenție" value={draft.agency?.name ?? "Toate agențiile"} onPress={() => setPicking("agency")} />
        </Section>
        {overview ? (
          <Section title="Sortare">
            <Pills label="Sortare" options={overview.sorts} isOn={(v) => draft.sort === v} onToggle={(v) => patch({ sort: v })} />
          </Section>
        ) : null}
      </ScrollView>
      <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[12px]" style={{ paddingBottom: insets.bottom + 12 }}>
        <ToastLift />
        {problem ? (
          <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
            {problem}
          </Text>
        ) : null}
        <View className="flex-row gap-[8px]">
          <Button variant="tinted" className="min-h-[52px] flex-1 px-[8px]" disabled={active === 0} accessibilityState={{ disabled: active === 0 }} style={active === 0 ? { opacity: 0.5 } : undefined} onPress={() => setDraft(clearCollabFilters(draft))}>
            Șterge filtrele
          </Button>
          <Button className="min-h-[52px] flex-[1.25] px-[8px]" disabled={problem !== null} accessibilityState={{ disabled: problem !== null }} style={problem ? { opacity: 0.5 } : undefined} onPress={apply}>
            Arată ofertele
          </Button>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
