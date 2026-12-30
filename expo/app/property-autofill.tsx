import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SectionTitle } from "@/components/app/SectionTitle";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Empty } from "@/components/app/Empty";
import { Toggle } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { type AiOverview, type Autofill, autofillChoice, autofillDefaults, creditsLine, creditsWord, handTexts, toggled } from "@/lib/ai";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { problemText, useStore } from "@/lib/store";
import { space, useThemeColors } from "@/lib/theme";
import { HABI_TEXT, habiAutofillPhotos } from "@/lib/habi-texts";
import { useHabiNamed } from "@/lib/use-habi-name";

/**
 * „Anunț din poze și voce”: Habi proposes values for the listing's empty fields from its saved photos and from
 * what the agent says or writes. Only what the agent ticks and saves reaches the listing.
 */
export default function PropertyAutofillScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const named = useHabiNamed();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { fetchAiOverview } = store;
  const [ai, setAi] = useState<AiOverview | null>(null);
  const [text, setText] = useState("");
  const [withPhotos, setWithPhotos] = useState(true);
  const [proposal, setProposal] = useState<Autofill | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState<"propose" | "save" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [refused, setRefused] = useState<string[]>([]);

  const loadCredits = useCallback(() => {
    fetchAiOverview()
      .then(setAi)
      .catch(() => setAi((before) => before));
  }, [fetchAiOverview]);
  useEffect(loadCredits, [loadCredits]);

  const propose = () => {
    if (busy) return;
    setBusy("propose");
    setProblem(null);
    setRefused([]);
    store
      .proposeAutofill(id, text.trim(), withPhotos)
      .then((next) => {
        setProposal(next);
        setSelected(autofillDefaults(next));
      })
      .catch((error: unknown) => setProblem(problemText(error, "Propunerile nu au putut fi făcute. Verifică internetul și încearcă din nou.")))
      .finally(() => {
        setBusy(null);
        loadCredits();
      });
  };

  const choice = proposal ? autofillChoice(proposal, selected) : { values: {}, overrides: [] };
  const count = Object.keys(choice.values).length;

  const save = () => {
    if (busy || count === 0) return;
    setBusy("save");
    setProblem(null);
    store
      .saveAutofill(id, choice.values, choice.overrides)
      .then((left) => {
        success();
        setRefused(left);
        const saved = Object.keys(choice.values);
        setProposal((before) => (before ? { ...before, fields: before.fields.filter((f) => !saved.includes(f.key)), corrections: before.corrections.filter((c) => !saved.includes(c.key)) } : before));
        setSelected([]);
        toast.show({ message: left.length > 0 ? "O parte din valori au fost salvate în anunț." : "Valorile bifate au fost salvate în anunț." });
      })
      .catch((error: unknown) => setProblem(problemText(error, "Valorile nu au putut fi salvate. Verifică internetul și încearcă din nou.")))
      .finally(() => setBusy(null));
  };

  const formOnly = proposal ? [...proposal.fields.filter((f) => f.formOnly), ...proposal.corrections.filter((c) => c.formOnly)] : [];
  const fields = proposal?.fields.filter((f) => !f.formOnly) ?? [];
  const corrections = proposal?.corrections.filter((c) => !c.formOnly) ?? [];
  const nothing = proposal !== null && fields.length + corrections.length + formOnly.length === 0 && !proposal.description;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={Platform.OS === "ios" ? 96 : 0} className="bg-background">
      <Stack.Screen options={{ title: "Anunț din poze și voce" }} />
      {!ai ? (
        <SkeletonRows className="mt-inset" count={4} />
      ) : !ai.autofillEnabled ? (
        <Empty title="Funcția nu este pornită" description="„Anunț din poze și voce” este oprită pentru agenția ta. Administratorul o poate porni de pe site." action={{ label: "Înapoi", onPress: () => router.back() }} />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group, gap: space.item }]}>
          <Text variant="caption" className="text-[15px] leading-[20px]">
            {named(HABI_TEXT.autofillIntro)}
          </Text>
          <Input
            value={text}
            onChangeText={setText}
            multiline
            maxLength={4000}
            editable={busy === null}
            placeholder="De exemplu: 2 dormitoare, centrală proprie, balcon închis, parcare în curte."
            placeholderTextColor={colors.mutedForeground}
            accessibilityLabel="Ce știi despre proprietate"
            className="min-h-[132px]"
          />
          <Text variant="caption">Poți dicta cu microfonul de pe tastatură.</Text>
          <Toggle label="Folosește pozele anunțului" detail="Primele 20, fără planuri și fără poze confidențiale" value={withPhotos} onChange={setWithPhotos} disabled={busy !== null} />
          {problem ? (
            <Text accessibilityRole="alert" className="font-m text-[15px] leading-[20px] text-destructive">
              {problem}
            </Text>
          ) : null}
          <Button variant={proposal ? "ghost" : "default"} className="min-h-[52px]" disabled={busy !== null || (!withPhotos && !text.trim())} onPress={propose}>
            {busy === "propose" ? named(HABI_TEXT.autofillBusy) : `${proposal ? "Cere din nou propuneri" : "Propune valori"} · ${creditsWord(ai.autofillCost)}`}
          </Button>
          <Text variant="caption">{creditsLine(ai)}</Text>

          {busy === "propose" && !proposal ? <View className="h-[160px] rounded-card bg-muted" accessibilityLabel="Se pregătesc propunerile" /> : null}

          {proposal ? (
            <>
              <Text variant="caption" className="text-[15px] leading-[20px]">
                {proposal.photosUsed > 0 ? named(habiAutofillPhotos(proposal.photosUsed)) : named(HABI_TEXT.autofillNoPhotos)}
              </Text>
              {nothing ? <Text className="font-m">Nicio valoare nouă de propus. Adaugă mai multe detalii și cere din nou.</Text> : null}

              {fields.length > 0 ? (
                <>
                  <SectionTitle className="mt-stack">Câmpuri goale</SectionTitle>
                  <View className="gap-stack rounded-card bg-card p-inset">
                    {fields.map((field) => (
                      <Toggle
                        key={field.key}
                        label={`${field.label}: ${field.valueText}`}
                        detail={field.review ? `${field.source} · verifică înainte să salvezi` : field.source}
                        value={selected.includes(field.key)}
                        onChange={(on) => setSelected((before) => toggled(before, field.key, on))}
                        disabled={busy !== null}
                      />
                    ))}
                  </View>
                </>
              ) : null}

              {corrections.length > 0 ? (
                <>
                  <SectionTitle className="mt-stack">Diferă de ce este salvat</SectionTitle>
                  <View className="gap-stack rounded-card bg-card p-inset">
                    {corrections.map((item) => (
                      <Toggle
                        key={item.key}
                        label={`${item.label}: ${item.currentText} → ${item.valueText}`}
                        detail={item.reason}
                        value={selected.includes(item.key)}
                        onChange={(on) => setSelected((before) => toggled(before, item.key, on))}
                        disabled={busy !== null}
                      />
                    ))}
                  </View>
                </>
              ) : null}

              {fields.length + corrections.length > 0 ? (
                <Button className="min-h-[52px]" disabled={busy !== null || count === 0} onPress={save}>
                  {busy === "save" ? "Se salvează…" : count === 0 ? "Bifează ce vrei să salvezi" : `Salvează în anunț (${count})`}
                </Button>
              ) : null}
              {refused.length > 0 ? (
                <Text accessibilityRole="alert" className="font-m text-[15px] leading-[20px] text-destructive">
                  Nu s-au salvat, pentru că au fost completate între timp sau nu se potrivesc: {refused.join(", ")}.
                </Text>
              ) : null}

              {formOnly.length > 0 ? (
                <>
                  <SectionTitle className="mt-stack">De completat din formular</SectionTitle>
                  <View className="gap-stack rounded-card bg-card p-inset">
                    {formOnly.map((item) => (
                      <Text key={item.key} className="font-m text-[15px] leading-[22px]">
                        {item.label}: {item.valueText}
                      </Text>
                    ))}
                    <Button variant="tinted" className="min-h-[48px]" onPress={() => router.push({ pathname: "/property-form", params: { id } })}>
                      Editează detaliile
                    </Button>
                  </View>
                </>
              ) : null}

              {proposal.description ? (
                <>
                  <SectionTitle className="mt-stack">Descriere propusă</SectionTitle>
                  <View className="gap-item rounded-card bg-card p-inset">
                    <Text className="font-m text-[15px] leading-[22px]">{proposal.description}</Text>
                    <Button
                      variant="tinted"
                      className="min-h-[48px]"
                      onPress={() => {
                        handTexts(id, { description: proposal.description ?? "" });
                        router.push({ pathname: "/property-text", params: { id } });
                      }}
                    >
                      Folosește descrierea
                    </Button>
                    <Text variant="caption">Ajunge în formularul „Titlu și descriere”, nesalvată.</Text>
                  </View>
                </>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}
