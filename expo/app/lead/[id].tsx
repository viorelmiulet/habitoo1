import { router, Stack, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/app/Avatar";
import { Photo } from "@/components/app/Photo";
import { SectionTitle } from "@/components/app/SectionTitle";
import { EmptyState, SegmentedControl, useNow } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { STAGES, type Stage } from "@/lib/data";
import { tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { agoLabel, price } from "@/lib/schedule";
import { call, whatsapp } from "@/lib/screen";
import { useStore } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { radius, space, useThemeColors } from "@/lib/theme";

const STAGE_OPTIONS = STAGES.map((s) => ({ label: s.label, value: s.value }));

export default function LeadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const now = useNow("minute");
  const toast = useToast();
  const [note, setNote] = useState("");
  const lead = store.lead(id);

  if (!lead) {
    return (
      <View className="flex-1 bg-background">
        <EmptyState title="Lead-ul nu mai este aici" action={{ label: "Înapoi", onPress: () => router.back() }} />
      </View>
    );
  }

  const matches = store.properties.filter((p) => lead.matchIds.includes(p.id));

  const changeStage = (stage: Stage) => {
    if (stage === lead.stage) return;
    const before = lead.stage;
    tick();
    store.setStage(lead.id, stage);
    toast.show({ message: "Etapă schimbată", action: { label: "Anulează", onPress: () => store.setStage(lead.id, before) } });
  };

  const saveNote = () => {
    if (!note.trim()) return;
    store.addNote(lead.id, note);
    setNote("");
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <Stack.Screen options={{ title: "" }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[readable, { paddingHorizontal: space.margin, paddingTop: space.stack, paddingBottom: insets.bottom + space.group }]}
      >
        <View className="flex-row items-center gap-inset">
          <Avatar name={lead.name} size={64} />
          <View className="flex-1">
            <Text className="font-mx text-[28px] leading-[34px] tracking-tight">{lead.name}</Text>
            <Text variant="caption" className="text-[15px] leading-[20px]">
              {lead.source}, {agoLabel(lead.createdAt, now)}
            </Text>
          </View>
        </View>

        <View className="mt-margin flex-row gap-stack">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Sună-l pe ${lead.name}`}
            onPress={() => call(lead.phone)}
            className="min-h-[52px] flex-1 flex-row items-center justify-center gap-stack rounded-control bg-primary active:opacity-80"
          >
            <SymbolView {...symbolProps("phone.fill")} size={18} tintColor={colors.primaryForeground} />
            <Text className="font-mb text-primary-foreground">Sună</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Scrie-i lui ${lead.name} pe WhatsApp`}
            onPress={() => whatsapp(lead.phone)}
            className="min-h-[52px] flex-1 flex-row items-center justify-center gap-stack rounded-control bg-secondary active:opacity-80"
          >
            <SymbolView {...symbolProps("message.fill")} size={18} tintColor={colors.foreground} />
            <Text className="font-mb">WhatsApp</Text>
          </Pressable>
        </View>
        <Text variant="caption" className="mt-stack text-center text-[15px] leading-[20px]">
          {lead.phone}
        </Text>

        <SectionTitle className="mt-group">Ce caută</SectionTitle>
        <Text>{lead.wants}</Text>

        <SectionTitle className="mt-group">Etapă</SectionTitle>
        <SegmentedControl options={STAGE_OPTIONS} value={lead.stage} onChange={changeStage} />

        {matches.length > 0 ? (
          <>
            <SectionTitle className="mt-group">Proprietăți potrivite</SectionTitle>
            <View className="overflow-hidden rounded-card bg-card">
              {matches.map((property, i) => (
                <View key={property.id}>
                  {i > 0 ? <View className="ml-[104px] h-hairline bg-border" /> : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${property.title}, ${price(property.price, property.deal)}`}
                    onPress={() => router.push(`/property/${property.id}`)}
                    className="min-h-[84px] flex-row items-center gap-item p-item active:bg-secondary"
                  >
                    <Photo photo={property.photo} style={{ width: 80, height: 60, borderRadius: radius.control - 4 }} />
                    <View className="flex-1">
                      <Text className="font-mb text-[17px] leading-[22px]">{price(property.price, property.deal)}</Text>
                      <Text variant="caption" className="text-[15px] leading-[20px]" numberOfLines={2}>
                        {property.title}, {property.zone}
                      </Text>
                    </View>
                  </Pressable>
                </View>
              ))}
            </View>
          </>
        ) : null}

        <SectionTitle className="mt-group">Notițe</SectionTitle>
        <View className="flex-row items-end gap-stack">
          <Input
            className="flex-1"
            value={note}
            onChangeText={setNote}
            placeholder="Scrie o notiță"
            accessibilityLabel="Notiță nouă"
            multiline
          />
          <Button onPress={saveNote} disabled={!note.trim()} className={note.trim() ? "" : "opacity-40"}>
            Adaugă
          </Button>
        </View>
        {lead.notes.map((n) => (
          <View key={`${n.at}-${n.text}`} className="mt-item rounded-card bg-card p-inset">
            <Text>{n.text}</Text>
            <Text variant="caption" className="mt-inline">
              {agoLabel(n.at, now)}
            </Text>
          </View>
        ))}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
