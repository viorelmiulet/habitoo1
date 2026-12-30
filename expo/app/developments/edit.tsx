import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, type TextInputProps, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices, Field } from "@/components/app/Choices";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { DEVELOPMENT_NO_CHANGES, DEVELOPMENT_SAVE, DEVELOPMENT_SAVED, DEVELOPMENT_SAVING, type DevelopmentDetail, type DevelopmentForm, developmentProblem, formChanges, formDirty } from "@/lib/developments";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { developmentLoadProblem, ownerActionProblem, useStore } from "@/lib/store";
import { useChrome } from "@/lib/theme";

type TextKey = Exclude<keyof DevelopmentForm, "status" | "constructionStage" | "currency">;

/** The development's main data, with one save button; the CRM checks every value with the site's own rules. */
export default function DevelopmentEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { fetchDevelopment, saveDevelopment } = useStore();
  const insets = useSafeAreaInsets();
  const chrome = useChrome();
  const toast = useToast();
  const [detail, setDetail] = useState<DevelopmentDetail | null>(null);
  const [form, setForm] = useState<DevelopmentForm | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);

  const load = useCallback(() => {
    setProblem(null);
    fetchDevelopment(id)
      .then((answer) => {
        if (!answer.form) {
          setProblem(developmentProblem("access", "development", "Doar administratorul agenției sau agentul ansamblului îl poate edita."));
          return;
        }
        setDetail(answer);
        setForm(answer.form);
      })
      .catch((error: unknown) => setProblem(developmentLoadProblem(error, "development")));
  }, [id, fetchDevelopment]);
  useEffect(load, [load]);

  const saved = detail?.form ?? null;
  const dirty = saved && form ? formDirty(saved, form) : false;
  const set = (key: keyof DevelopmentForm, value: string) => {
    setForm((was) => (was ? { ...was, [key]: value } : was));
    setFailed(null);
  };

  const save = () => {
    if (!saved || !form || lock.current) return;
    if (!dirty) {
      setFailed(DEVELOPMENT_NO_CHANGES);
      return;
    }
    lock.current = true;
    setSaving(true);
    setFailed(null);
    saveDevelopment(id, formChanges(saved, form))
      .then(() => {
        success();
        toast.show({ message: DEVELOPMENT_SAVED });
        router.back();
      })
      .catch((error: unknown) => {
        lock.current = false;
        setSaving(false);
        setFailed(ownerActionProblem(error, "Ansamblul nu a putut fi salvat. Încearcă din nou."));
      });
  };

  const text = (key: TextKey, label: string, props: Omit<TextInputProps, "value" | "onChangeText"> = {}) =>
    form ? (
      <Field label={label}>
        <Input value={form[key]} onChangeText={(value) => set(key, value)} accessibilityLabel={label} placeholderTextColor={chrome.placeholder} className="bg-card text-[16px] leading-[22px]" {...props} />
      </Field>
    ) : null;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>Editează ansamblul</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={load} />
      ) : !form || !detail ? (
        <View accessibilityLabel="Se încarcă ansamblul" className="gap-[14px] px-[20px] pt-[12px]">
          {[0, 1, 2, 3, 4].map((i) => (
            <View key={i} className="h-[52px] rounded-[14px] bg-card" />
          ))}
        </View>
      ) : (
        <>
          <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 14 }]}>
            {text("name", "Nume ansamblu")}
            <Field label="Status">
              <Choices label="Status" options={detail.choices.statuses.map((s) => ({ value: s.key, label: s.label }))} value={form.status} onChange={(value) => set("status", value)} />
            </Field>
            {text("developerName", "Dezvoltator")}
            {text("developerWebsite", "Site-ul dezvoltatorului", { placeholder: "https://", keyboardType: "url", autoCapitalize: "none", autoCorrect: false })}
            {text("developerPhone", "Telefon dezvoltator", { keyboardType: "phone-pad", textContentType: "telephoneNumber" })}
            {text("developerEmail", "Email dezvoltator", { keyboardType: "email-address", autoCapitalize: "none", autoCorrect: false, textContentType: "emailAddress" })}
            {text("district", "Zonă")}
            <Field label="Stadiu construcție">
              <Choices label="Stadiu construcție" options={[{ value: "", label: "Nespecificat" }, ...detail.choices.stages.map((stage) => ({ value: stage, label: stage }))]} value={form.constructionStage} onChange={(value) => set("constructionStage", value)} />
            </Field>
            {text("deliveryDate", "Data livrării", { placeholder: "AAAA-LL-ZZ", keyboardType: "numbers-and-punctuation", autoCorrect: false })}
            {text("buildingsCount", "Număr clădiri", { keyboardType: "number-pad" })}
            {text("floorsCount", "Număr etaje", { keyboardType: "number-pad" })}
            {text("totalUnits", "Număr total unități", { keyboardType: "number-pad" })}
            {text("priceFrom", "Preț minim", { keyboardType: "decimal-pad", placeholder: "Calculat din unități" })}
            {text("priceTo", "Preț maxim", { keyboardType: "decimal-pad", placeholder: "Calculat din unități" })}
            <Field label="Monedă">
              <Choices label="Monedă" options={detail.choices.currencies.map((currency) => ({ value: currency, label: currency }))} value={form.currency} onChange={(value) => set("currency", value)} />
            </Field>
            {text("description", "Descriere", { multiline: true, textAlignVertical: "top", className: "min-h-[140px] bg-card text-[16px] leading-[22px]" })}
            <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{detail.webNote}</Text>
          </ScrollView>
          <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
            <ToastLift />
            {failed ? (
              <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
                {failed}
              </Text>
            ) : null}
            <Button className="min-h-[52px]" disabled={saving} onPress={save}>
              {saving ? DEVELOPMENT_SAVING : DEVELOPMENT_SAVE}
            </Button>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}
