import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Platform, Pressable, ScrollView, Share, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/app/Avatar";
import { IconButton } from "@/components/app/IconButton";
import { LoadError } from "@/components/app/LoadError";
import { Photo } from "@/components/app/Photo";
import { SectionTitle } from "@/components/app/SectionTitle";
import { SkeletonBlock } from "@/components/app/Skeleton";
import { EmptyState } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { ZoomTarget } from "@/components/ui/ZoomLink";
import { roomsLabel, statusNote } from "@/lib/data";
import { readable } from "@/lib/layout";
import { price } from "@/lib/schedule";
import { call } from "@/lib/screen";
import { problemText, useStore } from "@/lib/store";
import { space, useThemeColors } from "@/lib/theme";

export default function PropertyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [failed, setFailed] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const property = store.property(id);
  const detail = store.propertyDetail(id);
  const { loadProperty } = store;

  const load = useCallback(() => {
    setFailed(null);
    loadProperty(id)
      .catch((error: unknown) => setFailed(problemText(error, "Fișa proprietății nu a putut fi încărcată.")))
      .finally(() => setLoaded(true));
  }, [id, loadProperty]);

  useEffect(load, [load]);

  if (!property) {
    return (
      <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
        {!loaded ? (
          <SkeletonBlock className="m-margin h-[280px]" />
        ) : (
          <EmptyState title="Proprietatea nu mai este aici" description={failed ?? undefined} action={{ label: "Înapoi", onPress: () => router.back() }} />
        )}
      </View>
    );
  }

  const cost = price(property.price, property.deal, property.currency);
  const rooms = roomsLabel(property.rooms);
  const note = statusNote(property.status);
  const matches = store.leads.filter((l) => l.propertyId === property.id);
  const facts = [
    property.rooms !== null ? { value: String(property.rooms), label: property.rooms === 1 ? "cameră" : "camere" } : null,
    property.area !== null ? { value: String(Math.round(property.area)), label: "mp utili" } : null,
    detail?.floor ? { value: detail.floor, label: "etaj" } : null,
    detail?.year ? { value: String(detail.year), label: "an" } : null,
  ].filter((fact): fact is { value: string; label: string } => fact !== null);
  const photoUrls = detail && detail.photoUrls.length > 0 ? detail.photoUrls : [property.photoUrl];
  const photoStyle = { width, aspectRatio: Platform.OS === "web" ? 4 / 3 : 1.1 };

  const share = () => {
    const lines = [
      [property.title, property.zone].filter(Boolean).join(", "),
      cost,
      [rooms, property.area !== null ? `${Math.round(property.area)} mp` : null, detail?.floor ? `etaj ${detail.floor}` : null].filter(Boolean).join(", "),
      property.address,
    ].filter(Boolean);
    Share.share({ message: lines.join("\n") }).catch(() => undefined);
  };

  return (
    <ScrollView className="flex-1 bg-background" contentInsetAdjustmentBehavior="never" contentContainerStyle={{ paddingBottom: insets.bottom + space.group }}>
      <ZoomTarget>
        <FlatList
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          data={photoUrls}
          keyExtractor={(url, i) => `${i}-${url ?? "none"}`}
          accessibilityLabel={`Fotografii: ${property.title}`}
          renderItem={({ item, index }) => <Photo url={item} label={`Fotografia ${index + 1} din ${photoUrls.length}`} style={photoStyle} />}
        />
      </ZoomTarget>

      <View style={readable} className="px-margin pt-margin">
        <Text className="font-mx text-[34px] leading-[41px] tracking-tight" style={{ fontVariant: ["tabular-nums"] }}>
          {cost}
        </Text>
        <Text className="mt-inline font-mb text-[22px] leading-[28px]">{property.title}</Text>
        <Text variant="caption" className="mt-inline text-[15px] leading-[20px]">
          {[property.address, note].filter(Boolean).join(" · ")}
        </Text>

        {facts.length > 0 ? (
          <View className="mt-margin flex-row rounded-card bg-card py-inset">
            {facts.map((fact) => (
              <View key={fact.label} className="flex-1 items-center px-inline">
                <Text className="text-center font-mb text-[17px] leading-[22px]" style={{ fontVariant: ["tabular-nums"] }}>
                  {fact.value}
                </Text>
                <Text variant="caption">{fact.label}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {failed && !detail ? (
          <View className="-mx-margin">
            <LoadError message={failed} onRetry={load} />
          </View>
        ) : null}
        {!detail && !failed ? <SkeletonBlock className="mt-margin h-[96px]" /> : null}
        {detail?.description ? <Text className="mt-margin">{detail.description}</Text> : null}

        <Button className="mt-margin min-h-[52px]" onPress={share}>
          Distribuie detaliile
        </Button>

        {detail?.owner ? (
          <>
            <SectionTitle className="mt-group">Proprietar</SectionTitle>
            <OwnerCard name={detail.owner.name} phone={detail.owner.phone} tint={colors.foreground} />
          </>
        ) : null}

        {matches.length > 0 ? (
          <>
            <SectionTitle className="mt-group">Lead-uri pentru această proprietate</SectionTitle>
            <View className="overflow-hidden rounded-card bg-card">
              {matches.map((lead, i) => (
                <View key={lead.id}>
                  {i > 0 ? <View className="ml-[72px] h-hairline bg-border" /> : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={lead.name}
                    onPress={() => router.push(`/lead/${lead.id}`)}
                    className="min-h-[72px] flex-row items-center gap-item p-inset active:bg-secondary"
                  >
                    <Avatar name={lead.name} size={40} />
                    <View className="flex-1">
                      <Text className="font-mb text-[17px] leading-[22px]">{lead.name}</Text>
                      {lead.wants || lead.source ? (
                        <Text variant="caption" className="text-[15px] leading-[20px]" numberOfLines={2}>
                          {lead.wants || lead.source}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {detail && detail.portals.length > 0 ? (
          <>
            <SectionTitle className="mt-group">Publicat pe</SectionTitle>
            <View className="overflow-hidden rounded-card bg-card">
              {detail.portals.map((portal, i) => (
                <View key={portal}>
                  {i > 0 ? <View className="ml-inset h-hairline bg-border" /> : null}
                  <View className="min-h-[48px] justify-center px-inset">
                    <Text className="font-ms">{portal}</Text>
                  </View>
                </View>
              ))}
            </View>
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

function OwnerCard({ name, phone, tint }: { name: string; phone: string | null; tint: string }) {
  return (
    <View className="flex-row items-center gap-item rounded-card bg-card p-inset">
      <Avatar name={name} />
      <View className="flex-1">
        <Text className="font-mb text-[17px] leading-[22px]">{name}</Text>
        <Text variant="caption" className="text-[15px] leading-[20px]">
          {phone ?? "Fără telefon"}
        </Text>
      </View>
      {phone ? <IconButton icon="phone.fill" label={`Sună-l pe ${name}`} tint={tint} onPress={() => call(phone)} /> : null}
    </View>
  );
}
