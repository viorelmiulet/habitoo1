import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AiShortcuts } from "@/components/app/AiShortcuts";
import { Avatar } from "@/components/app/Avatar";
import { Empty } from "@/components/app/Empty";
import { Icon } from "@/components/app/Icon";
import { LeadAiSection } from "@/components/app/LeadAiSection";
import { LoadError } from "@/components/app/LoadError";
import { Photo } from "@/components/app/Photo";
import { SkeletonRows } from "@/components/app/Skeleton";
import { TopBar } from "@/components/app/TopBar";
import { useNow } from "@/components/native";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { PICKABLE_STAGES, type Stage, stageLabel } from "@/lib/data";
import { tick } from "@/lib/haptics";
import { agoWords } from "@/lib/home";
import { readable } from "@/lib/layout";
import { leadByline, nextStage } from "@/lib/leads";
import { agoLabel, price } from "@/lib/schedule";
import { call, whatsapp } from "@/lib/screen";
import { problemText, useStore } from "@/lib/store";
import { useChrome, useTagTones, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { whatsappNumber } from "@/lib/whatsapp";
import { useHabiRoom } from "@/lib/habi-bubble-store";

/** True while the keyboard is up: the note bar then drops the room it keeps for the home indicator. */
function useKeyboardUp(): boolean {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const shown = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", () => setUp(true));
    const hidden = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setUp(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return up;
}

/** A small name above a card's content, as the model writes them. */
function CardLabel({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="font-mb text-[13px] leading-[18px] text-muted-foreground">
      {children}
    </Text>
  );
}

export default function LeadScreen() {
  // The last row can be scrolled above Habi's bubble.
  const habiRoom = useHabiRoom();
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const colors = useThemeColors();
  const chrome = useChrome();
  const tags = useTagTones();
  const insets = useSafeAreaInsets();
  const keyboardUp = useKeyboardUp();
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
        <TopBar backLabel="Înapoi la lead-uri">
          <Text className="flex-1 font-ms text-[15px] leading-[21px] text-muted-foreground">Lead-uri</Text>
        </TopBar>
        {!loaded ? (
          <SkeletonRows className="mt-group" count={3} />
        ) : (
          <Empty title="Lead-ul nu mai este aici" description={failed ?? undefined} action={{ label: "Înapoi", onPress: () => router.back() }} />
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
      .catch((error: unknown) => toast.error(problemText(error, "Etapa nu a putut fi schimbată")));
  };

  const saveNote = () => {
    const text = note.trim();
    if (!text || saving) return;
    setSaving(true);
    store
      .addNote(lead.id, text)
      .then(() => setNote(""))
      .catch((error: unknown) => toast.error(problemText(error, "Notița nu a putut fi salvată")))
      .finally(() => setSaving(false));
  };

  const chip = lead.stage === "new" ? tags.copper : lead.stage === "won" ? tags.green : { background: colors.secondary, text: colors.foreground };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar backLabel="Înapoi la lead-uri">
        <Text className="flex-1 font-ms text-[15px] leading-[21px] text-muted-foreground">Lead-uri</Text>
        <View className="h-[30px] justify-center rounded-full px-[12px]" style={{ backgroundColor: chip.background }}>
          <Text className="font-mb text-[13px] leading-[18px]" style={{ color: chip.text }}>
            {stageLabel(lead.stage)}
          </Text>
        </View>
      </TopBar>
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 + habiRoom, gap: 12 }]}
      >
        <View className="flex-row items-center gap-[14px]">
          <Avatar name={lead.name} size={56} tone="accent" />
          <View className="min-w-0 flex-1">
            <Text accessibilityRole="header" className="font-mx tracking-[-0.6px] text-[24px] leading-[30px] text-foreground" numberOfLines={2}>
              {lead.name}
            </Text>
            <Text className="font-m text-[14px] leading-[20px] text-muted-foreground" numberOfLines={1}>
              {leadByline(lead.source, agoWords(lead.createdAt, now))}
            </Text>
          </View>
        </View>

        <View className="flex-row gap-[8px]">
          {phone ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Sună-l pe ${lead.name}`}
                onPress={() => call(phone)}
                className="h-[64px] flex-1 items-center justify-center gap-[4px] rounded-[16px] bg-primary active:opacity-80"
              >
                <Icon name="phone" size={20} color={chrome.onAccent} weight={2} />
                <Text className="font-mb text-[14px] leading-[19px] text-primary-foreground">Sună</Text>
              </Pressable>
              {whatsappNumber(phone) ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Scrie-i lui ${lead.name} pe WhatsApp`}
                  onPress={() => void whatsapp(phone)}
                  className="h-[64px] flex-1 items-center justify-center gap-[4px] rounded-[16px] bg-card active:opacity-80"
                >
                  <Icon name="chat" size={20} color={colors.foreground} weight={2} />
                  <Text className="font-mb text-[14px] leading-[19px] text-foreground">WhatsApp</Text>
                </Pressable>
              ) : null}
            </>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Programează o vizionare"
            onPress={planViewing}
            className="h-[64px] flex-1 items-center justify-center gap-[4px] rounded-[16px] bg-card active:opacity-80"
          >
            <Icon name="calendar" size={20} color={colors.foreground} weight={2} />
            <Text className="font-mb text-[14px] leading-[19px] text-foreground">Vizionare</Text>
          </Pressable>
        </View>
        {phone ? null : <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">Lead-ul nu are un număr de telefon.</Text>}

        {lead.wants ? (
          <View className="gap-[6px] rounded-[20px] bg-card p-[14px]">
            <CardLabel>Ce caută</CardLabel>
            <Text className="font-m text-[15px] leading-[22px] text-foreground">{lead.wants}</Text>
          </View>
        ) : null}

        {property ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Întreabă de ${property.title}, ${price(property.price, property.deal, property.currency)}`}
            onPress={() => router.push(`/property/${property.id}`)}
            className="flex-row items-center gap-[12px] rounded-[20px] bg-card p-[12px] active:opacity-80"
          >
            <Photo flat url={property.photoUrl} style={{ width: 84, height: 64, borderRadius: 12 }} />
            <View className="min-w-0 flex-1">
              <CardLabel>Întreabă de</CardLabel>
              <Text className="font-mb text-[15px] leading-[20px] text-foreground" numberOfLines={1}>
                {property.title}
              </Text>
              <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
                {[property.zone, price(property.price, property.deal, property.currency)].filter(Boolean).join(" · ")}
              </Text>
            </View>
            <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
          </Pressable>
        ) : null}

        <LeadAiSection leadId={lead.id} name={lead.name} phone={phone} />

        <View className="overflow-hidden rounded-[20px] bg-card">
          <View className="min-h-[56px] flex-row items-center gap-[10px] pl-[14px] pr-[6px]">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Etapă: ${stageLabel(lead.stage)}. Alege altă etapă`}
              aria-expanded={stagesOpen}
              onPress={() => setStagesOpen((open) => !open)}
              className="min-h-[44px] flex-1 flex-row items-center gap-[10px] active:opacity-70"
            >
              <Text className="font-ms text-[14px] leading-[19px] text-muted-foreground">Etapă</Text>
              <Text className="font-mb text-[15px] leading-[21px] text-foreground">{stageLabel(lead.stage)}</Text>
              <Icon name={stagesOpen ? "up" : "down"} size={14} color={colors.mutedForeground} weight={2.4} />
            </Pressable>
            {next ? (
              <Pressable accessibilityRole="button" onPress={() => changeStage(next)} className="h-[44px] flex-row items-center gap-[4px] rounded-[14px] px-[12px] active:bg-secondary">
                <Text className="font-mb text-[14px] leading-[19px]" style={{ color: tags.copper.text }}>
                  Mută la {stageLabel(next)}
                </Text>
                <Icon name="right" size={14} color={tags.copper.text} weight={2.4} />
              </Pressable>
            ) : null}
          </View>
          {stagesOpen
            ? stages.map((stage) => {
                const selected = stage === lead.stage;
                const pickable = PICKABLE_STAGES.includes(stage);
                return (
                  <View key={stage}>
                    <View className="ml-[14px] h-[1px] bg-border" />
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ selected, disabled: !pickable }}
                      disabled={!pickable}
                      onPress={() => changeStage(stage)}
                      className="min-h-[48px] flex-row items-center justify-between px-[14px] active:bg-secondary"
                    >
                      <Text className={cn("text-[15px] leading-[20px] text-foreground", selected ? "font-mb" : "font-m")}>{stageLabel(stage)}</Text>
                      {selected ? <Icon name="check" size={18} color={colors.brassText} weight={2.2} /> : null}
                    </Pressable>
                  </View>
                );
              })
            : null}
        </View>

        <AiShortcuts kind="lead" id={lead.id} name={lead.name} />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Contract nou, cu datele lead-ului"
          onPress={() => router.push({ pathname: "/contracts/new", params: { leadId: lead.id } })}
          className="min-h-[56px] flex-row items-center gap-[12px] rounded-[20px] bg-card px-[14px] active:opacity-80"
        >
          <Icon name="note" size={20} color={colors.foreground} weight={2} />
          <View className="min-w-0 flex-1">
            <Text className="font-mb text-[15px] leading-[21px] text-foreground">Contract nou</Text>
            <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">Cu datele lead-ului</Text>
          </View>
          <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
        </Pressable>

        {notesLoading || notes.length > 0 ? (
          <Text accessibilityRole="header" className="mt-[4px] font-mb text-[15px] leading-[20px] text-foreground">
            Notițe
          </Text>
        ) : null}
        {failed && !detail ? (
          <View className="mx-[-20px]">
            <LoadError message={failed} onRetry={load} />
          </View>
        ) : null}
        {notesLoading ? <View className="h-[64px] rounded-[20px] bg-muted" accessibilityLabel="Se încarcă notițele" /> : null}
        {notes.map((n) => (
          <View key={n.id} className="gap-[4px] rounded-[20px] bg-card p-[14px]">
            <Text className="font-m text-[15px] leading-[22px] text-foreground">{n.text}</Text>
            <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{agoLabel(n.at, now)}</Text>
          </View>
        ))}
      </ScrollView>

      <View className="border-t border-border px-[20px] pt-[10px]" style={{ paddingBottom: keyboardUp ? 10 : Math.max(insets.bottom - 8, 10), backgroundColor: chrome.bar }}>
        <ToastLift />
        <View style={readable} className="flex-row items-end gap-[8px]">
          <TextInput
            className="max-h-[132px] min-h-[48px] flex-1 rounded-[14px] bg-background px-[14px] py-[13.5px] font-m text-[15px] leading-[21px] text-foreground"
            value={note}
            onChangeText={setNote}
            placeholder="Scrie o notiță despre client"
            placeholderTextColor={chrome.placeholder}
            accessibilityLabel="Notiță nouă"
            multiline
            rows={1}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSave }}
            disabled={!canSave}
            onPress={saveNote}
            className={cn("h-[48px] items-center justify-center rounded-[14px] bg-secondary px-[16px] active:opacity-80", saving && "opacity-40")}
          >
            <Text className="font-mb text-[15px] leading-[21px] text-foreground">{saving ? "Se salvează…" : "Salvează"}</Text>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
