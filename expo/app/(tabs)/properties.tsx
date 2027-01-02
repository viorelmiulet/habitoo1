import { router } from "expo-router";
import { Rise, useRise } from "@/components/app/Rise";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, useWindowDimensions, View, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Empty } from "@/components/app/Empty";
import { Icon } from "@/components/app/Icon";
import { LoadError } from "@/components/app/LoadError";
import { Photo } from "@/components/app/Photo";
import { SearchField } from "@/components/app/SearchField";
import { Segments } from "@/components/app/Segments";
import { TabActionFab } from "@/components/tab-action";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToastClearance } from "@/components/ui/Toast";
import { ZoomLink } from "@/components/ui/ZoomLink";
import { holdSelection } from "@/lib/bulk-selection";
import type { PropertyListItem } from "@/lib/data";
import { readable } from "@/lib/layout";
import { BULK_DONE, BULK_PUBLISH, BULK_SELECT, BULK_WITHDRAW, selectionLine, toggleListing } from "@/lib/portal-hub";
import { cardPrice, propertyCardLabel, propertyFacts, propertyTags } from "@/lib/properties";
import { price } from "@/lib/schedule";
import { useTabPadding } from "@/lib/screen";
import { useStore } from "@/lib/store";
import { tabAction } from "@/lib/tabs";
import { brand, useTagTones, useThemeColors } from "@/lib/theme";

type Filter = "toate" | "sale" | "rent";

const FILTERS: { label: string; value: Filter }[] = [
  { label: "Toate", value: "toate" },
  { label: "Vânzare", value: "sale" },
  { label: "Închiriere", value: "rent" },
];

export default function PropertiesScreen() {
  const rise = useRise();
  const store = useStore();
  const pad = useTabPadding();
  const [query, setQuery] = useState(store.propertyFilter.q);
  const filter: Filter = store.propertyFilter.deal === "sale" || store.propertyFilter.deal === "rent" ? store.propertyFilter.deal : "toate";
  const { searchProperties, propertyFilter } = store;
  // MB3: several listings at once, for „Publică” and „Retrage” through the site's queue; null when not choosing.
  const [chosen, setChosen] = useState<string[] | null>(null);
  const openBulk = (mode: "publish" | "withdraw") => {
    if (!chosen || chosen.length === 0) return;
    holdSelection(chosen);
    setChosen(null);
    router.push({ pathname: "/portal-bulk", params: { mode } });
  };
  const latest = useRef(propertyFilter);
  latest.current = propertyFilter;

  // The CRM does the searching, a moment after the agent stops typing.
  useEffect(() => {
    if (query === latest.current.q) return;
    const timer = setTimeout(() => searchProperties({ ...latest.current, q: query }), 350);
    return () => clearTimeout(timer);
  }, [query, searchProperties]);

  const searching = Boolean(propertyFilter.q.trim()) || propertyFilter.deal !== null;
  const ready = store.state === "ready";

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <FlatList
        data={ready ? store.properties : []}
        keyExtractor={(p) => p.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[readable, pad, { flexGrow: 1 }]}
        onEndReachedThreshold={0.6}
        onEndReached={store.loadMoreProperties}
        ListHeaderComponent={
          <View className="pb-[12px]">
            <View className="gap-[12px] px-[20px]">
              <View className="flex-row items-center justify-between gap-[12px]">
                <Text accessibilityRole="header" className="flex-1 font-mx tracking-[-0.7px] text-[28px] leading-[34px] text-foreground">
                  Proprietăți
                </Text>
                {ready && store.properties.length > 0 ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={chosen ? BULK_DONE : `${BULK_SELECT} mai multe anunțuri`} className="min-h-[44px] min-w-[44px] items-end justify-center active:opacity-60" onPress={() => setChosen(chosen ? null : [])}>
                    <Text className="font-mb text-[16px] leading-[22px] text-brass-text">{chosen ? BULK_DONE : BULK_SELECT}</Text>
                  </Pressable>
                ) : null}
              </View>
              {ready ? (
                <>
                  <SearchField value={query} onChangeText={setQuery} placeholder="Caută după zonă, adresă sau referință" accessibilityLabel="Caută proprietăți" />
                  <Segments
                    label="Tip tranzacție"
                    options={FILTERS}
                    value={filter}
                    onChange={(value: Filter) => searchProperties({ q: query, deal: value === "toate" ? null : value })}
                  />
                </>
              ) : null}
            </View>
            {store.state === "loading" ? <PropertyCardSkeletons className="mt-[12px]" /> : null}
            {store.state === "error" || store.state === "unavailable" ? (
              <LoadError message={store.problem ?? "Proprietățile nu au putut fi încărcate."} onRetry={store.state === "error" ? store.reload : undefined} />
            ) : null}
          </View>
        }
        ItemSeparatorComponent={Separator}
        ListEmptyComponent={
          !ready ? undefined : store.propertiesLoading ? (
            <PropertyCardSkeletons />
          ) : searching ? (
            <Empty title="Nimic găsit" description="Încearcă altă zonă sau alt filtru." />
          ) : (
            <Empty title="Nicio proprietate" description="Proprietățile tale din Habitoo apar aici." action={{ label: "Adaugă o proprietate", onPress: () => router.push("/property-form") }} />
          )
        }
        ListFooterComponent={ready && store.propertiesLoading && store.properties.length > 0 ? <ActivityIndicator className="my-inset" /> : undefined}
        renderItem={({ item, index }) => (
            <Rise by={rise} index={index}>
              <PropertyRow property={item} picking={chosen ? { picked: chosen.includes(item.id), onToggle: () => setChosen((was) => (was ? toggleListing(was, item.id) : was)) } : undefined} />
            </Rise>
          )}
      />
      {chosen ? (
        <View className="gap-[8px] border-t border-border bg-background px-[20px] pb-[12px] pt-[10px]">
          <BarLift />
          <Text accessibilityLiveRegion="polite" className="font-ms text-[14px] leading-[19px] text-muted-foreground">
            {selectionLine(chosen.length)}
          </Text>
          <View className="flex-row gap-[10px]">
            <View className="flex-1">
              <Button className="min-h-[48px]" disabled={chosen.length === 0} onPress={() => openBulk("publish")}>
                {BULK_PUBLISH}
              </Button>
            </View>
            <View className="flex-1">
              <Button variant="tinted" className="min-h-[48px]" disabled={chosen.length === 0} onPress={() => openBulk("withdraw")}>
                {BULK_WITHDRAW}
              </Button>
            </View>
          </View>
        </View>
      ) : (
        <TabActionFab action={tabAction} />
      )}
    </KeyboardAvoidingView>
  );
}

/**
 * The selection bar stands above the bottom bar, so it says how high its top edge is from the safe-area edge:
 * short messages and the assistant's bubble then stand above it, never over its buttons.
 */
function BarLift() {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const ref = useRef<ViewInstance>(null);
  const [top, setTop] = useState<number | null>(null);
  useToastClearance(top === null ? 0 : Math.max(0, height - insets.bottom - top));
  return <View ref={ref} pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={() => ref.current?.measureInWindow((_x, y) => setTop(Math.round(y)))} />;
}

function Separator() {
  return <View className="h-[12px]" />;
}

/** The shape of the cards that are on their way. */
function PropertyCardSkeletons({ className }: { className?: string }) {
  return (
    <View accessibilityLabel="Se încarcă" className={`gap-[12px] px-[20px] ${className ?? ""}`}>
      {[0, 1, 2].map((i) => (
        <View key={i} className="overflow-hidden rounded-[20px] bg-card">
          <View className="h-[124px] w-full bg-muted" />
          <View className="gap-[8px] px-[14px] pb-[14px] pt-[12px]">
            <View className="h-[20px] w-2/5 rounded-full bg-muted" />
            <View className="h-[16px] w-4/5 rounded-full bg-muted" />
            <View className="h-[14px] w-3/5 rounded-full bg-muted" />
            <View className="mt-[4px] h-[26px] w-1/3 rounded-full bg-muted" />
          </View>
        </View>
      ))}
    </View>
  );
}

export function PropertyRow({ property, picking }: { property: PropertyListItem; picking?: { picked: boolean; onToggle: () => void } | undefined }) {
  const tones = useTagTones();
  const colors = useThemeColors();
  const cost = price(property.price, property.deal, property.currency, property.pricePlusVat);
  const facts = propertyFacts(property);
  const tags = propertyTags(property);
  const reference = property.reference?.trim();
  const body = (
        <View className="overflow-hidden rounded-[20px] bg-card">
          <Photo flat url={property.photoUrl} style={{ width: "100%", height: 124 }} />
          <View className="gap-[2px] px-[14px] pb-[14px] pt-[12px]">
            <View className="flex-row items-baseline gap-[8px]">
              <Text className="flex-1 font-mx text-[19px] leading-[26px] text-foreground" style={{ fontVariant: ["tabular-nums"] }} numberOfLines={1}>
                {cardPrice(cost)}
              </Text>
              {reference ? (
                <Text className="max-w-[45%] font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
                  {reference}
                </Text>
              ) : null}
            </View>
            <Text className="font-ms text-[15px] leading-[21px] text-foreground" numberOfLines={2}>
              {property.title}
            </Text>
            {facts ? (
              <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
                {facts}
              </Text>
            ) : null}
            {tags.length > 0 ? (
              <View className="mt-[8px] flex-row flex-wrap gap-[6px]">
                {tags.map((tag) => {
                  const ink = tag.tone === "neutral" ? colors.foreground : tones[tag.tone].text;
                  return (
                    <View
                      key={tag.key}
                      className="h-[26px] flex-row items-center gap-[5px] rounded-full px-[10px]"
                      style={{ backgroundColor: tag.tone === "neutral" ? colors.secondary : tones[tag.tone].background }}
                    >
                      <Icon name={tag.icon} size={14} color={ink} weight={2} />
                      <Text className="font-mb text-[12.5px] leading-[17px]" style={{ color: ink }}>
                        {tag.label}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>
        </View>
  );
  if (picking) {
    // While choosing, a tap ticks the listing instead of opening it.
    return (
      <View className="px-[20px]">
        <Pressable accessibilityRole="checkbox" accessibilityLabel={propertyCardLabel(property, cost)} accessibilityState={{ checked: picking.picked }} aria-checked={picking.picked} onPress={picking.onToggle} className="active:opacity-80">
          <View className="rounded-[22px]" style={{ borderWidth: 2, borderColor: picking.picked ? brand.brass : "transparent" }}>
            {body}
            <View className="absolute right-[10px] top-[10px] h-[30px] w-[30px] items-center justify-center rounded-full" style={picking.picked ? { backgroundColor: brand.brass } : { borderWidth: 2, borderColor: colors.card, backgroundColor: colors.background }}>
              {picking.picked ? <Icon name="check" size={18} weight={2.4} color={brand.navy} /> : null}
            </View>
          </View>
        </Pressable>
      </View>
    );
  }
  return (
    <View className="px-[20px]">
      <ZoomLink href={`/property/${property.id}`} accessibilityLabel={propertyCardLabel(property, cost)}>
        {body}
      </ZoomLink>
    </View>
  );
}
