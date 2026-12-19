import { router, useLocalSearchParams } from "expo-router";
import { Platform, Pressable, ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/app/Avatar";
import { IconButton } from "@/components/app/IconButton";
import { Photo } from "@/components/app/Photo";
import { SectionTitle } from "@/components/app/SectionTitle";
import { EmptyState } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { ZoomTarget } from "@/components/ui/ZoomLink";
import { readable } from "@/lib/layout";
import { price } from "@/lib/schedule";
import { call } from "@/lib/screen";
import { useStore } from "@/lib/store";
import { space, useThemeColors } from "@/lib/theme";

export default function PropertyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const property = store.property(id);

  if (!property) {
    return (
      <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
        <EmptyState title="Proprietatea nu mai este aici" action={{ label: "Înapoi", onPress: () => router.back() }} />
      </View>
    );
  }

  const matches = store.leads.filter((l) => l.matchIds.includes(property.id));
  const facts = [
    { value: property.rooms === 1 ? "1" : String(property.rooms), label: property.rooms === 1 ? "cameră" : "camere" },
    { value: `${property.area}`, label: "mp utili" },
    { value: property.floor, label: "etaj" },
    { value: String(property.year), label: "an" },
  ];

  const share = () => {
    Share.share({
      message: `${property.title}, ${property.zone}\n${price(property.price, property.deal)}\n${property.rooms} camere, ${property.area} mp, etaj ${property.floor}\n${property.address}`,
    }).catch(() => undefined);
  };

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ paddingBottom: insets.bottom + space.group }}
    >
      <ZoomTarget>
        <Photo photo={property.photo} label={`Fotografie: ${property.title}`} style={{ width: "100%", aspectRatio: Platform.OS === "web" ? 4 / 3 : 1.1 }} />
      </ZoomTarget>

      <View style={readable} className="px-margin pt-margin">
        <Text className="font-mx text-[34px] leading-[41px] tracking-tight" style={{ fontVariant: ["tabular-nums"] }}>
          {price(property.price, property.deal)}
        </Text>
        <Text className="mt-inline font-mb text-[22px] leading-[28px]">{property.title}</Text>
        <Text variant="caption" className="mt-inline text-[15px] leading-[20px]">
          {property.address}
        </Text>

        <View className="mt-margin flex-row rounded-card bg-card py-inset">
          {facts.map((fact) => (
            <View key={fact.label} className="flex-1 items-center">
              <Text className="font-mb text-[17px] leading-[22px]" style={{ fontVariant: ["tabular-nums"] }}>
                {fact.value}
              </Text>
              <Text variant="caption">{fact.label}</Text>
            </View>
          ))}
        </View>

        <Text className="mt-margin">{property.description}</Text>

        <Button className="mt-margin min-h-[52px]" onPress={share}>
          Trimite oferta
        </Button>

        <SectionTitle className="mt-group">Proprietar</SectionTitle>
        <View className="flex-row items-center gap-item rounded-card bg-card p-inset">
          <Avatar name={property.owner.name} />
          <View className="flex-1">
            <Text className="font-mb text-[17px] leading-[22px]">{property.owner.name}</Text>
            <Text variant="caption" className="text-[15px] leading-[20px]">
              {property.owner.phone}
            </Text>
          </View>
          <IconButton icon="phone.fill" label={`Sună-l pe ${property.owner.name}`} tint={colors.foreground} onPress={() => call(property.owner.phone)} />
        </View>

        {matches.length > 0 ? (
          <>
            <SectionTitle className="mt-group">Cereri potrivite</SectionTitle>
            <View className="overflow-hidden rounded-card bg-card">
              {matches.map((lead, i) => (
                <View key={lead.id}>
                  {i > 0 ? <View className="ml-[72px] h-hairline bg-border" /> : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${lead.name}, ${lead.wants}`}
                    onPress={() => router.push(`/lead/${lead.id}`)}
                    className="min-h-[72px] flex-row items-center gap-item p-inset active:bg-secondary"
                  >
                    <Avatar name={lead.name} size={40} />
                    <View className="flex-1">
                      <Text className="font-mb text-[17px] leading-[22px]">{lead.name}</Text>
                      <Text variant="caption" className="text-[15px] leading-[20px]" numberOfLines={2}>
                        {lead.wants}
                      </Text>
                    </View>
                  </Pressable>
                </View>
              ))}
            </View>
          </>
        ) : null}

        <SectionTitle className="mt-group">Publicat pe</SectionTitle>
        <View className="overflow-hidden rounded-card bg-card">
          {property.portals.map((portal, i) => (
            <View key={portal}>
              {i > 0 ? <View className="ml-inset h-hairline bg-border" /> : null}
              <View className="min-h-[48px] justify-center px-inset">
                <Text className="font-ms">{portal}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}
