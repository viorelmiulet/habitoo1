import { useState } from "react";
import { FlatList, KeyboardAvoidingView, Linking, Platform, View } from "react-native";

import { Photo } from "@/components/app/Photo";
import { EmptyState, SegmentedControl } from "@/components/native";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { ZoomLink } from "@/components/ui/ZoomLink";
import type { Property } from "@/lib/data";
import { readable } from "@/lib/layout";
import { price } from "@/lib/schedule";
import { useTabPadding } from "@/lib/screen";
import { useStore } from "@/lib/store";
import { radius } from "@/lib/theme";

type Filter = "toate" | "vanzare" | "inchiriere";

const FILTERS: { label: string; value: Filter }[] = [
  { label: "Toate", value: "toate" },
  { label: "Vânzare", value: "vanzare" },
  { label: "Închiriere", value: "inchiriere" },
];

const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

export default function PropertiesScreen() {
  const store = useStore();
  const pad = useTabPadding();
  const [filter, setFilter] = useState<Filter>("toate");
  const [query, setQuery] = useState("");

  const q = plain(query.trim());
  const shown = store.properties.filter(
    (p) => (filter === "toate" || p.deal === filter) && (!q || plain(`${p.title} ${p.zone} ${p.address}`).includes(q)),
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <FlatList
        data={shown}
        keyExtractor={(p) => p.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[readable, pad, { flexGrow: 1 }]}
        ListHeaderComponent={
          <View className="px-margin pb-inset">
            <Text variant="title" accessibilityRole="header">
              Proprietăți
            </Text>
            {store.properties.length > 0 ? (
              <View className="mt-item gap-item">
                <Input
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Caută după zonă sau adresă"
                  accessibilityLabel="Caută proprietăți"
                  autoCorrect={false}
                  returnKeyType="search"
                  clearButtonMode="while-editing"
                />
                <SegmentedControl options={FILTERS} value={filter} onChange={setFilter} />
              </View>
            ) : null}
          </View>
        }
        ItemSeparatorComponent={Separator}
        ListEmptyComponent={
          store.properties.length === 0 ? (
            <EmptyState
              title="Nicio proprietate"
              description="Portofoliul agenției apare aici după conectarea contului."
              action={{ label: "Deschide Habitoo în browser", onPress: () => Linking.openURL("https://habitoocrm.lovable.app/login").catch(() => undefined) }}
            />
          ) : (
            <EmptyState title="Nimic găsit" description="Încearcă altă zonă sau alt filtru." />
          )
        }
        renderItem={({ item }) => <PropertyRow property={item} />}
      />
    </KeyboardAvoidingView>
  );
}

function Separator() {
  return <View className="ml-[148px] mr-margin h-hairline bg-border" />;
}

export function PropertyRow({ property }: { property: Property }) {
  return (
    <ZoomLink href={`/property/${property.id}`} accessibilityLabel={`${property.title}, ${property.zone}, ${price(property.price, property.deal)}`}>
      <View className="min-h-[108px] flex-row items-center gap-inset px-margin py-item">
        <Photo photo={property.photo} style={{ width: 112, height: 84, borderRadius: radius.control }} />
        <View className="flex-1">
          <Text className="font-mx text-[17px] leading-[22px]" style={{ fontVariant: ["tabular-nums"] }}>
            {price(property.price, property.deal)}
          </Text>
          <Text className="font-ms text-[15px] leading-[20px]" numberOfLines={2}>
            {property.title}
          </Text>
          <Text variant="caption" className="mt-inline">
            {property.zone}
            {property.status === "Rezervat" ? ", rezervat" : ""}
          </Text>
        </View>
      </View>
    </ZoomLink>
  );
}
