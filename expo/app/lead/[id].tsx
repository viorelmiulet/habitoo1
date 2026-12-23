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
import { EmptyState, useNow } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { PICKABLE_STAGES, type Stage, stageLabel } from "@/lib/data";
import { tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { nextStage } from "@/lib/leads";
import { agoLabel, price } from "@/lib/schedule";
import { WHATSAPP_SYMBOL } from "@/lib/inbox";
import { call, whatsapp } from "@/lib/screen";
import { problemText, useStore } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { radius, space, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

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
  const [stagesOpen, setStagesOpen] = useState(false);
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
  const next = nextStage(lead.stage);
  const notes = detail?.notes ?? [];
  const notesLoading = !detail && !failed;
  const canSave = Boolean(note.trim()) && !saving;
  const planViewing = () =>
    router.push({
      pathname: "/activity-form",
      params: { kind: "viewing", leadId: lead.id, about: lead.name, ...(property ? { propertyId: property.id, title: `Vizionare: ${property.title}` } : { title: `Vizionare cu ${lead.name}` }) },
    });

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
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={Platform.OS === "ios" ? 96 : 0} className="bg-background">
      <Stack.Screen options={{ title: "" }} />
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[readable, { paddingHorizontal: space.margin, paddingTop: space.stack, paddingBottom: space.group }]}
      >
        <View className="flex-row items-center gap-inset">
          <Avatar name={lead.name} size={64} />
          <View className="flex-1">
            <View className="mb-inline self-start rounded-full bg-secondary px-stack py-[2px]">
              <Text className="font-ms text-[13px] leading-[18px] text-foreground">{stageLabel(lead.stage)}</Text>
            </View>
            <Text className="font-mx text-[28px] leading-[34px] tracking-tight">{lead.name}</Text>
            <Text variant="caption" className="text-[15px] leading-[20px]">
              {[lead.source, agoLabel(lead.createdAt, now)].filter(Boolean).join(", ")}
            </Text>
          </View>
        </View>

        <View className="mt-margin flex-row gap-stack">
          {phone ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Sună-l pe ${lead.name}`}
                onPress={() => call(phone)}
                className="min-h-[56px] flex-1 items-center justify-center gap-inline rounded-control bg-primary py-stack active:opacity-80"
              >
                <SymbolView {...symbolProps("phone.fill")} size={20} tintColor={colors.primaryForeground} />
                <Text className="font-mb text-[13px] leading-[18px] text-primary-foreground">Sună</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Scrie-i lui ${lead.name} pe WhatsApp`}
                onPress={() => (store.inbox.whatsappConnected ? router.push({ pathname: "/whatsapp/thread", params: { leadId: lead.id, name: lead.name } }) : whatsapp(phone))}
                className="min-h-[56px] flex-1 items-center justify-center gap-inline rounded-control bg-card py-stack active:opacity-80"
              >
                <SymbolView {...symbolProps(WHATSAPP_SYMBOL)} size={20} tintColor={colors.foreground} />
                <Text className="font-mb text-[13px] leading-[18px] text-foreground">WhatsApp</Text>
              </Pressable>
            </>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Programează o vizionare"
            onPress={planViewing}
            className="min-h-[56px] flex-1 items-center justify-center gap-inline rounded-control bg-card py-stack active:opacity-80"
          >
            <SymbolView {...symbolProps("calendar.badge.plus", { android: "event" })} size={20} tintColor={colors.foreground} />
            <Text className="font-mb text-[13px] leading-[18px] text-foreground">Vizionare</Text>
          </Pressable>
        </View>
        {phone ? (
          <Text variant="caption" className="mt-stack text-center text-[15px] leading-[20px]">
            {phone}
          </Text>
        ) : (
          <Text variant="caption" className="mt-stack text-[15px] leading-[20px]">
            Lead-ul nu are un număr de telefon.
          </Text>
        )}

        {lead.wants ? (
          <>
            <SectionTitle className="mt-group">Ce caută</SectionTitle>
            <View className="rounded-card bg-card p-inset">
              <Text>{lead.wants}</Text>
            </View>
          </>
        ) : null}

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

        <SectionTitle className="mt-group">Etapă</SectionTitle>
        <View className="overflow-hidden rounded-card bg-card">
          <View className="min-h-[60px] flex-row items-center justify-between gap-stack px-inset py-stack">
            <Text className="flex-1 font-mb text-[17px] leading-[22px]">{stageLabel(lead.stage)}</Text>
            {next ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => changeStage(next)}
                className="min-h-[44px] flex-row items-center justify-center gap-inline rounded-control bg-secondary px-inset active:opacity-80"
              >
                <Text className="font-mb text-[15px] leading-[20px] text-foreground">Mută la {stageLabel(next)}</Text>
                <SymbolView {...symbolProps("chevron.right")} size={14} tintColor={colors.foreground} />
              </Pressable>
            ) : null}
          </View>
          <View className="ml-inset h-hairline bg-border" />
          <Pressable
            accessibilityRole="button"
            aria-expanded={stagesOpen}
            onPress={() => setStagesOpen((open) => !open)}
            className="min-h-[48px] flex-row items-center justify-between px-inset active:bg-secondary"
          >
            <Text className="font-m">Altă etapă</Text>
            <SymbolView {...symbolProps(stagesOpen ? "chevron.up" : "chevron.down")} size={14} tintColor={colors.mutedForeground} />
          </Pressable>
          {stagesOpen
            ? stages.map((stage) => {
                const selected = stage === lead.stage;
                const pickable = PICKABLE_STAGES.includes(stage);
                return (
                  <View key={stage}>
                    <View className="ml-inset h-hairline bg-border" />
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
              })
            : null}
        </View>

        {notesLoading || notes.length > 0 ? <SectionTitle className="mt-group">Notițe</SectionTitle> : null}
        {failed && !detail ? (
          <View className="-mx-margin mt-stack">
            <LoadError message={failed} onRetry={load} />
          </View>
        ) : null}
        {notesLoading ? <View className="h-[64px] rounded-card bg-muted" accessibilityLabel="Se încarcă notițele" /> : null}
        {notes.map((n, i) => (
          <View key={n.id} className={cn("rounded-card bg-card p-inset", i > 0 && "mt-item")}>
            <Text>{n.text}</Text>
            <Text variant="caption" className="mt-inline">
              {agoLabel(n.at, now)}
            </Text>
          </View>
        ))}
      </ScrollView>

      <View className="border-t-hairline border-border bg-card px-margin pt-stack" style={{ paddingBottom: insets.bottom + space.stack }}>
        <View style={readable} className="flex-row items-end gap-stack">
          <Input
            className="max-h-[132px] flex-1"
            value={note}
            onChangeText={setNote}
            placeholder="Scrie o notiță"
            placeholderTextColor={colors.mutedForeground}
            accessibilityLabel="Notiță nouă"
            multiline
          />
          <Button onPress={saveNote} disabled={!canSave} className={cn("min-h-[48px]", !canSave && "opacity-40")}>
            {saving ? "Se salvează…" : "Salvează"}
          </Button>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
