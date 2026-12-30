import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices, Field } from "@/components/app/Choices";
import { LoadError } from "@/components/app/LoadError";
import { SectionTitle } from "@/components/app/SectionTitle";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Toggle } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { type AiOverview, applyProposal, creditsLine, creditsWord, DEFAULT_CHOICE, type DescriptionChoice, LENGTHS, type Proposal, takeTexts, TONES } from "@/lib/ai";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { problemText, useStore } from "@/lib/store";
import { space } from "@/lib/theme";

type Texts = { title: string; description: string };

/**
 * A listing's title and description, with the site's two AI helpers. AI only proposes: a text reaches the listing
 * when the agent takes it into the fields and presses Save.
 */
export default function PropertyTextScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [saved, setSaved] = useState<Texts | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [failed, setFailed] = useState<string | null>(null);
  const [ai, setAi] = useState<AiOverview | null>(null);
  const [choice, setChoice] = useState<DescriptionChoice>(DEFAULT_CHOICE);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState<"write" | "title" | "description" | "save" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { fetchPropertyTexts, fetchAiOverview } = store;

  const loadCredits = useCallback(() => {
    fetchAiOverview()
      .then(setAi)
      .catch(() => undefined);
  }, [fetchAiOverview]);

  const load = useCallback(() => {
    setFailed(null);
    fetchPropertyTexts(id)
      .then((texts) => {
        // A text chosen in the listing check arrives in the form unsaved, over what the listing holds.
        const handed = takeTexts(id);
        setSaved(texts);
        setTitle(handed?.title ?? texts.title);
        setDescription(handed?.description ?? texts.description);
      })
      .catch((error: unknown) => setFailed(problemText(error, "Textele anunțului nu au putut fi încărcate. Verifică internetul și încearcă din nou.")));
    loadCredits();
  }, [fetchPropertyTexts, id, loadCredits]);

  useEffect(load, [load]);

  const pick = (next: Partial<DescriptionChoice>) => {
    setChoice((before) => ({ ...before, ...next }));
    // A proposal belongs to the choices it was written with.
    setProposal(null);
  };

  const write = () => {
    if (busy) return;
    setBusy("write");
    setProblem(null);
    store
      .proposeDescription(id, choice)
      .then(setProposal)
      .catch((error: unknown) => setProblem(problemText(error, "Descrierea nu a putut fi scrisă. Verifică internetul și încearcă din nou.")))
      .finally(() => {
        setBusy(null);
        loadCredits();
      });
  };

  const use = (mode: "replace" | "append") => {
    if (!proposal?.valid) return;
    const next = applyProposal({ title, description }, proposal, mode);
    setTitle(next.title);
    setDescription(next.description);
    setProposal(null);
    toast.show({ message: "Textul e în formular. Apasă Salvează ca să ajungă în anunț." });
  };

  const correct = (field: "title" | "description") => {
    const original = field === "title" ? title : description;
    if (busy || !original.trim()) return;
    const set = field === "title" ? setTitle : setDescription;
    setBusy(field);
    setProblem(null);
    store
      .correctText(field, original)
      .then((result) => {
        if (result.text === original) {
          toast.show({ message: "Nimic de corectat" });
          return;
        }
        set(result.text);
        toast.show({ message: result.note ?? "Text corectat", action: { label: "Anulează", onPress: () => set(original) } });
      })
      .catch((error: unknown) => setProblem(problemText(error, "Textul nu a putut fi corectat. Verifică internetul și încearcă din nou.")))
      .finally(() => {
        setBusy(null);
        loadCredits();
      });
  };

  const save = () => {
    if (busy) return;
    if (!title.trim()) {
      setProblem("Titlul este obligatoriu.");
      return;
    }
    setBusy("save");
    setProblem(null);
    store
      .savePropertyTexts(id, { title: title.trim(), description: description.trim() })
      .then(() => {
        success();
        toast.show({ message: "Titlul și descrierea au fost salvate" });
        router.back();
      })
      .catch((error: unknown) => {
        setProblem(problemText(error, "Textele nu au putut fi salvate. Verifică internetul și încearcă din nou."));
        setBusy(null);
      });
  };

  const changed = saved !== null && (title.trim() !== saved.title.trim() || description.trim() !== saved.description.trim());

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <Stack.Screen options={{ title: "Titlu și descriere" }} />
      {failed ? (
        <LoadError message={failed} onRetry={load} />
      ) : !saved ? (
        <SkeletonRows className="mt-inset" count={4} />
      ) : (
        <>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={[readable, { padding: space.margin, paddingBottom: space.group, gap: space.item }]}
          >
            <Field label="Titlu">
              <Input value={title} onChangeText={setTitle} maxLength={200} accessibilityLabel="Titlu" placeholder="Apartament 3 camere, Aviatorilor" />
            </Field>
            <Field label="Descriere">
              <Input value={description} onChangeText={setDescription} multiline maxLength={10000} accessibilityLabel="Descriere" className="min-h-[180px]" textAlignVertical="top" />
            </Field>
            {ai?.correctionEnabled ? (
              <View className="flex-row gap-stack">
                <Button variant="tinted" className="min-h-[48px] flex-1" disabled={busy !== null || !title.trim()} onPress={() => correct("title")}>
                  {busy === "title" ? "Se corectează…" : "Corectează titlul"}
                </Button>
                <Button variant="tinted" className="min-h-[48px] flex-1" disabled={busy !== null || !description.trim()} onPress={() => correct("description")}>
                  {busy === "description" ? "Se corectează…" : "Corectează descrierea"}
                </Button>
              </View>
            ) : null}
            {ai?.correctionEnabled ? (
              <Text variant="caption">Corectarea schimbă doar diacriticele, punctuația și greșelile de tastare. Costă {creditsWord(ai.correctionCost)}.</Text>
            ) : null}

            {ai?.descriptionEnabled ? (
              <>
                <SectionTitle className="mt-group">Scrie cu AI</SectionTitle>
                <Text variant="caption" className="text-[15px] leading-[20px]">
                  Din datele salvate ale anunțului. Fără telefoane, agenție sau lucruri care nu sunt în anunț.
                </Text>
                <Field label="Ton">
                  <Choices label="Ton" options={TONES} value={choice.tone} onChange={(tone) => pick({ tone })} />
                </Field>
                <Field label="Lungime">
                  <Choices label="Lungime" options={LENGTHS} value={choice.length} onChange={(length) => pick({ length })} />
                </Field>
                <View className="rounded-card bg-card px-inset py-stack">
                  <Toggle label="Folosește pozele" detail="Doar lumină, finisaje, mobilier și priveliște" value={choice.withPhotos} onChange={(withPhotos) => pick({ withPhotos })} />
                  <Toggle label="Menționează prețul" value={choice.withPrice} onChange={(withPrice) => pick({ withPrice })} />
                  <Toggle label="Menționează adresa exactă" value={choice.withAddress} onChange={(withAddress) => pick({ withAddress })} />
                </View>
                {proposal ? (
                  <View className="gap-item rounded-card bg-card p-inset">
                    <Text variant="caption" className="font-ms">
                      Propunerea AI
                    </Text>
                    <Text className="font-mb">{proposal.title}</Text>
                    <Text className="font-m text-[15px] leading-[22px]">{proposal.description}</Text>
                    {proposal.valid ? null : (
                      <View accessibilityRole="alert" className="gap-inline">
                        <Text className="font-ms text-[15px] leading-[20px] text-destructive">Textul nu a trecut verificarea și nu poate fi folosit.</Text>
                        {proposal.warnings.map((warning) => (
                          <Text key={warning} className="font-m text-[15px] leading-[20px] text-destructive">
                            {warning}
                          </Text>
                        ))}
                      </View>
                    )}
                    {proposal.valid ? (
                      <View className="flex-row gap-stack">
                        <Button className="min-h-[48px] flex-1" onPress={() => use("replace")}>
                          Înlocuiește
                        </Button>
                        <Button variant="tinted" className="min-h-[48px] flex-1" onPress={() => use("append")}>
                          Adaugă la final
                        </Button>
                      </View>
                    ) : null}
                    <Button variant="ghost" className="min-h-[48px]" disabled={busy !== null} onPress={write}>
                      {busy === "write" ? "Se scrie…" : `Scrie din nou · ${creditsWord(ai.descriptionCost)}`}
                    </Button>
                  </View>
                ) : (
                  <Button variant="tinted" className="min-h-[52px]" disabled={busy !== null} onPress={write}>
                    {busy === "write" ? "Se scrie descrierea…" : `Scrie descrierea · ${creditsWord(ai.descriptionCost)}`}
                  </Button>
                )}
                <Text variant="caption">{creditsLine(ai)}</Text>
              </>
            ) : ai ? (
              <Text variant="caption" className="mt-group text-[15px] leading-[20px]">
                Scrierea descrierii cu AI este oprită pentru agenția ta.
              </Text>
            ) : null}
          </ScrollView>
          <View className="bg-background px-margin pt-stack" style={{ paddingBottom: insets.bottom + space.stack }}><ToastLift />
            <View style={readable} className="gap-stack">
              {problem ? (
                <Text accessibilityRole="alert" className="font-m text-[15px] leading-[20px] text-destructive">
                  {problem}
                </Text>
              ) : null}
              <Button className="min-h-[52px]" disabled={busy !== null || !changed} onPress={save}>
                {busy === "save" ? "Se salvează…" : changed ? "Salvează" : "Nicio modificare"}
              </Button>
            </View>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}
