import { router, Stack, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/app/Avatar";
import { AiShortcuts } from "@/components/app/AiShortcuts";
import { LeadAiSection } from "@/components/app/LeadAiSection";
import { LoadError } from "@/components/app/LoadError";
import { Photo } from "@/components/app/Photo";
import { SectionTitle } from "@/components/app/SectionTitle";
import { SkeletonRows } from "@/components/app/Skeleton";
import { EmptyState, HeaderActions, useNow } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { PICKABLE_STAGES, type Stage, stageLabel } from "@/lib/data";
import { tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { agoLabel, price } from "@/lib/schedule";
import { WHATSAPP_SYMBOL } from "@/lib/inbox";
import { call, whatsapp } from "@/lib/screen";
import { problemText, useStore } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { radius, space, useThemeColors } from "@/lib/theme";

export default function LeadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const now = useNow("minute");
  const toast = useToast();
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const lead = store.lead(id);
  const detail = store.leadDetail(id);
  const { loadLead } = store;

  const load = useCallback(() => {
    setFailed(null);
    loadLead(id)
      .catch((error: unknown) => setFailed(problemText(error, "Fișa lead-ului nu a putut fi încărcată.")))
      .finally(() => setLoaded(true));
  }, [id, loadLead]);

  useEffect(load, [load]);

  if (!lead) {
    return (
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title: "" }} />
        {!loaded ? (
          <SkeletonRows className="mt-group" count={3} />
        ) : (
          <EmptyState title="Lead-ul nu mai este aici" description={failed ?? undefined} action={{ label: "Înapoi", onPress: () => router.back() }} />
        )}
      </View>
    );
  }

  const phone = lead.phone;
  const property = detail?.property ?? (lead.propertyId ? store.property(lead.propertyId) : undefined);
  const stages: Stage[] = PICKABLE_STAGES.includes(lead.stage) ? PICKABLE_STAGES : [...PICKABLE_STAGES, lead.stage];

  const changeStage = (stage: Stage) => {
    if (stage === lead.stage || !PICKABLE_STAGES.includes(stage)) return;
    const before = lead.stage;
    tick();
    store
      .setStage(lead.id, stage)
      .then(() =>
        toast.show({
          message: "Etapă schimbată",
          action: PICKABLE_STAGES.includes(before)
            ? { label: "Anulează", onPress: () => void store.setStage(lead.id, before).catch(() => undefined) }
            : undefined,
        }),
      )
      .catch((error: unknown) => toast.show({ message: problemText(error, "Etapa nu a putut fi schimbată") }));
  };

  const saveNote = () => {
    const text = note.trim();
    if (!text || saving) return;
    setSaving(true);
    store
      .addNote(lead.id, text)
      .then(() => setNote(""))
      .catch((error: unknown) => toast.show({ message: problemText(error, "Notița nu a putut fi salvată") }))
      .finally(() => setSaving(false));
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <Stack.Screen options={{ title: "" }} />
      <HeaderActions
        actions={[
          {
            label: "Programează o vizionare",
            icon: "calendar.badge.plus",
            android: "event",
            onPress: () =>
              router.push({
                pathname: "/activity-form",
                params: { kind: "viewing", leadId: lead.id, about: lead.name, ...(property ? { propertyId: property.id, title: `Vizionare: ${property.title}` } : { title: `Vizionare cu ${lead.name}` }) },
              }),
          },
        ]}
      />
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
              {[lead.source, agoLabel(lead.createdAt, now)].filter(Boolean).join(", ")}
            </Text>
          </View>
        </View>

        {phone ? (
          <>
            <View className="mt-margin flex-row gap-stack">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Sună-l pe ${lead.name}`}
                onPress={() => call(phone)}
                className="min-h-[52px] flex-1 flex-row items-center justify-center gap-stack rounded-control bg-primary active:opacity-80"
              >
                <SymbolView {...symbolProps("phone.fill")} size={18} tintColor={colors.primaryForeground} />
                <Text className="font-mb text-primary-foreground">Sună</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Scrie-i lui ${lead.name} pe WhatsApp`}
                onPress={() => (store.inbox.whatsappConnected ? router.push({ pathname: "/whatsapp/thread", params: { leadId: lead.id, name: lead.name } }) : whatsapp(phone))}
                className="min-h-[52px] flex-1 flex-row items-center justify-center gap-stack rounded-control bg-secondary active:opacity-80"
              >
                <SymbolView {...symbolProps(WHATSAPP_SYMBOL)} size={18} tintColor={colors.foreground} />
                <Text className="font-mb">WhatsApp</Text>
              </Pressable>
            </View>
            <Text variant="caption" className="mt-stack text-center text-[15px] leading-[20px]">
              {phone}
            </Text>
          </>
        ) : (
          <Text variant="caption" className="mt-margin text-[15px] leading-[20px]">
            Lead-ul nu are un număr de telefon.
          </Text>
        )}

        {lead.wants ? (
          <>
            <SectionTitle className="mt-group">Ce caută</SectionTitle>
            <Text>{lead.wants}</Text>
          </>
        ) : null}

        <SectionTitle className="mt-group">Etapă</SectionTitle>
        <View className="overflow-hidden rounded-card bg-card">
          {stages.map((stage, i) => {
            const selected = stage === lead.stage;
            const pickable = PICKABLE_STAGES.includes(stage);
            return (
              <View key={stage}>
                {i > 0 ? <View className="ml-inset h-hairline bg-border" /> : null}
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected, disabled: !pickable }}
                  disabled={!pickable}
                  onPress={() => changeStage(stage)}
                  className="min-h-[48px] flex-row items-center justify-between px-inset active:bg-secondary"
                >
                  <Text className={selected ? "font-mb" : "font-m"}>{stageLabel(stage)}</Text>
                  {selected ? <SymbolView {...symbolProps("checkmark")} size={18} tintColor={colors.brassText} /> : null}
                </Pressable>
              </View>
            );
          })}
        </View>

        {property ? (
          <>
            <SectionTitle className="mt-group">Proprietatea cerută</SectionTitle>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${property.title}, ${price(property.price, property.deal, property.currency)}`}
              onPress={() => router.push(`/property/${property.id}`)}
              className="min-h-[84px] flex-row items-center gap-item rounded-card bg-card p-item active:bg-secondary"
            >
              <Photo url={property.photoUrl} style={{ width: 80, height: 60, borderRadius: radius.control - 4 }} />
              <View className="flex-1">
                <Text className="font-mb text-[17px] leading-[22px]">{price(property.price, property.deal, property.currency)}</Text>
                <Text variant="caption" className="text-[15px] leading-[20px]" numberOfLines={2}>
                  {[property.title, property.zone].filter(Boolean).join(", ")}
                </Text>
              </View>
            </Pressable>
          </>
        ) : null}

        <LeadAiSection leadId={lead.id} name={lead.name} phone={phone} />
        <AiShortcuts kind="lead" id={lead.id} name={lead.name} />

        <SectionTitle className="mt-group">Notițe</SectionTitle>
        <View className="flex-row items-end gap-stack">
          <Input className="flex-1" value={note} onChangeText={setNote} placeholder="Scrie o notiță" accessibilityLabel="Notiță nouă" multiline />
          <Button onPress={saveNote} disabled={!note.trim() || saving} className={note.trim() && !saving ? "" : "opacity-40"}>
            {saving ? "Se salvează…" : "Adaugă"}
          </Button>
        </View>
        {failed && !detail ? (
          <View className="-mx-margin">
            <LoadError message={failed} onRetry={load} />
          </View>
        ) : null}
        {!detail && !failed ? <View className="mt-item h-[64px] rounded-card bg-muted" accessibilityLabel="Se încarcă notițele" /> : null}
        {(detail?.notes ?? []).map((n) => (
          <View key={n.id} className="mt-item rounded-card bg-card p-inset">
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
