import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, View } from "react-native";

import { LoadError } from "@/components/app/LoadError";
import { Photo } from "@/components/app/Photo";
import { EmptyState, SegmentedControl } from "@/components/native";
import { TabActionFab } from "@/components/tab-action";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { ZoomLink } from "@/components/ui/ZoomLink";
import type { PropertyListItem } from "@/lib/data";
import { readable } from "@/lib/layout";
import { propertyCardLabel, propertyFacts, propertyTags } from "@/lib/properties";
import { price } from "@/lib/schedule";
import { useTabPadding } from "@/lib/screen";
import { useStore } from "@/lib/store";
import { tabAction } from "@/lib/tabs";
import { useTagTones } from "@/lib/theme";

type Filter = "toate" | "sale" | "rent";

const FILTERS: { label: string; value: Filter }[] = [
  { label: "Toate", value: "toate" },
  { label: "Vânzare", value: "sale" },
  { label: "Închiriere", value: "rent" },
];

export default function PropertiesScreen() {
  const store = useStore();
  const pad = useTabPadding();
  const [query, setQuery] = useState(store.propertyFilter.q);
  const filter: Filter = store.propertyFilter.deal === "sale" || store.propertyFilter.deal === "rent" ? store.propertyFilter.deal : "toate";
  const { searchProperties, propertyFilter } = store;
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
          <View className="pb-inset">
            <View className="px-margin">
              <View className="flex-row items-end justify-between">
                <Text variant="title" accessibilityRole="header" className="flex-1">
                  Proprietăți
                </Text>
              </View>
              {ready ? (
                <View className="mt-item gap-item">
                  <Input
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Caută după zonă, adresă sau referință"
                    accessibilityLabel="Caută proprietăți"
                    autoCorrect={false}
                    returnKeyType="search"
                    clearButtonMode="while-editing"
                  />
                  <SegmentedControl
                    options={FILTERS}
                    value={filter}
                    onChange={(value: Filter) => searchProperties({ q: query, deal: value === "toate" ? null : value })}
                  />
                </View>
              ) : null}
            </View>
            {store.state === "loading" ? <PropertyCardSkeletons className="mt-inset" /> : null}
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
            <EmptyState title="Nimic găsit" description="Încearcă altă zonă sau alt filtru." />
          ) : (
            <EmptyState title="Nicio proprietate" description="Proprietățile tale din Habitoo apar aici." action={{ label: "Adaugă o proprietate", onPress: () => router.push("/property-form") }} />
          )
        }
        ListFooterComponent={ready && store.propertiesLoading && store.properties.length > 0 ? <ActivityIndicator className="my-inset" /> : undefined}
        renderItem={({ item }) => <PropertyRow property={item} />}
      />
      <TabActionFab action={tabAction} />
    </KeyboardAvoidingView>
  );
}

function Separator() {
  return <View className="h-item" />;
}

/** The shape of the cards that are on their way. */
function PropertyCardSkeletons({ className }: { className?: string }) {
  return (
    <View accessibilityLabel="Se încarcă" className={`gap-item px-margin ${className ?? ""}`}>
      {[0, 1, 2].map((i) => (
        <View key={i} className="overflow-hidden rounded-card bg-card">
          <View className="w-full bg-muted" style={{ aspectRatio: 16 / 10 }} />
          <View className="gap-stack p-inset">
            <View className="h-[20px] w-2/5 rounded-full bg-muted" />
            <View className="h-[16px] w-4/5 rounded-full bg-muted" />
            <View className="h-[14px] w-3/5 rounded-full bg-muted" />
            <View className="mt-inline h-[24px] w-1/3 rounded-full bg-muted" />
          </View>
        </View>
      ))}
    </View>
  );
}

export function PropertyRow({ property }: { property: PropertyListItem }) {
  const tones = useTagTones();
  const cost = price(property.price, property.deal, property.currency);
  const facts = propertyFacts(property);
  const tags = propertyTags(property);
  const reference = property.reference?.trim();
  return (
    <View className="px-margin">
      <ZoomLink href={`/property/${property.id}`} accessibilityLabel={propertyCardLabel(property, cost)}>
        <View className="overflow-hidden rounded-card bg-card">
          <Photo url={property.photoUrl} style={{ width: "100%", aspectRatio: 16 / 10 }} />
          <View className="p-inset">
            <View className="flex-row items-baseline gap-item">
              <Text className="flex-1 font-mx text-[20px] leading-[26px]" style={{ fontVariant: ["tabular-nums"] }}>
                {cost}
              </Text>
              {reference ? (
                <Text variant="caption" numberOfLines={1} className="max-w-[45%]">
                  {reference}
                </Text>
              ) : null}
            </View>
            <Text className="mt-inline font-ms text-[15px] leading-[20px]" numberOfLines={2}>
              {property.title}
            </Text>
            {facts ? (
              <Text variant="caption" className="mt-inline">
                {facts}
              </Text>
            ) : null}
            {tags.length > 0 ? (
              <View className="mt-item flex-row flex-wrap gap-stack">
                {tags.map((tag) => {
                  const tone = tag.tone === "neutral" ? null : tones[tag.tone];
                  return (
                    <View key={tag.key} className={`rounded-full px-item py-inline ${tone ? "" : "bg-secondary"}`} style={tone ? { backgroundColor: tone.background } : undefined}>
                      <Text className={`font-ms text-[12px] leading-[16px] ${tone ? "" : "text-foreground"}`} style={tone ? { color: tone.text } : undefined}>
                        {tag.label}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>
        </View>
      </ZoomLink>
    </View>
  );
}
