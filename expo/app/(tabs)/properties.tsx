import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, View } from "react-native";

import { IconButton } from "@/components/app/IconButton";
import { LoadError } from "@/components/app/LoadError";
import { Photo } from "@/components/app/Photo";
import { SkeletonRows } from "@/components/app/Skeleton";
import { EmptyState, SegmentedControl } from "@/components/native";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { ZoomLink } from "@/components/ui/ZoomLink";
import { type Property, statusNote } from "@/lib/data";
import { readable } from "@/lib/layout";
import { price } from "@/lib/schedule";
import { useTabPadding } from "@/lib/screen";
import { useStore } from "@/lib/store";
import { radius, useThemeColors } from "@/lib/theme";

type Filter = "toate" | "sale" | "rent";

const FILTERS: { label: string; value: Filter }[] = [
  { label: "Toate", value: "toate" },
  { label: "Vânzare", value: "sale" },
  { label: "Închiriere", value: "rent" },
];

export default function PropertiesScreen() {
  const store = useStore();
  const pad = useTabPadding();
  const colors = useThemeColors();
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
                {ready ? <IconButton icon="plus" label="Proprietate nouă" tint={colors.foreground} onPress={() => router.push("/property-form")} /> : null}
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
            {store.state === "loading" ? <SkeletonRows className="mt-inset" photo count={5} /> : null}
            {store.state === "error" || store.state === "unavailable" ? (
              <LoadError message={store.problem ?? "Proprietățile nu au putut fi încărcate."} onRetry={store.state === "error" ? store.reload : undefined} />
            ) : null}
          </View>
        }
        ItemSeparatorComponent={Separator}
        ListEmptyComponent={
          !ready ? undefined : store.propertiesLoading ? (
            <SkeletonRows photo count={5} />
          ) : searching ? (
            <EmptyState title="Nimic găsit" description="Încearcă altă zonă sau alt filtru." />
          ) : (
            <EmptyState title="Nicio proprietate" description="Proprietățile tale din Habitoo apar aici." action={{ label: "Adaugă o proprietate", onPress: () => router.push("/property-form") }} />
          )
        }
        ListFooterComponent={ready && store.propertiesLoading && store.properties.length > 0 ? <ActivityIndicator className="my-inset" /> : undefined}
        renderItem={({ item }) => <PropertyRow property={item} />}
      />
    </KeyboardAvoidingView>
  );
}

function Separator() {
  return <View className="ml-[148px] mr-margin h-hairline bg-border" />;
}

export function PropertyRow({ property }: { property: Property }) {
  const note = statusNote(property.status);
  const cost = price(property.price, property.deal, property.currency);
  return (
    <ZoomLink href={`/property/${property.id}`} accessibilityLabel={`${property.title}, ${property.zone}, ${cost}`}>
      <View className="min-h-[108px] flex-row items-center gap-inset px-margin py-item">
        <Photo url={property.photoUrl} style={{ width: 112, height: 84, borderRadius: radius.control }} />
        <View className="flex-1">
          <Text className="font-mx text-[17px] leading-[22px]" style={{ fontVariant: ["tabular-nums"] }}>
            {cost}
          </Text>
          <Text className="font-ms text-[15px] leading-[20px]" numberOfLines={2}>
            {property.title}
          </Text>
          {property.zone || note ? (
            <Text variant="caption" className="mt-inline">
              {[property.zone, note].filter(Boolean).join(", ")}
            </Text>
          ) : null}
        </View>
      </View>
    </ZoomLink>
  );
}
