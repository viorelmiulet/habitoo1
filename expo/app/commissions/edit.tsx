import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, type TextInputProps, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices, Field } from "@/components/app/Choices";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { SearchPick } from "@/components/app/ResultParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { DateField } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { COMMISSION_ADD, COMMISSION_SAVE, COMMISSION_SAVING, type CommissionForm, commissionSaveInput, type CommissionValues, dayDate, isoDay, saveLock } from "@/lib/results";
import { ownerActionProblem, resultsLoadProblem, useStore } from "@/lib/store";
import { useChrome } from "@/lib/theme";

type TextKey = "locationText" | "transactionValue" | "agencyCommission" | "agentAmount" | "notes";

/** „Adaugă comision” and „Modifică comisionul”: the site's form, with the amounts typed by hand and one save button. */
export default function CommissionEditScreen() {
  const params = useLocalSearchParams<{ id?: string; contractId?: string; propertyId?: string }>();
  const { fetchCommissionForm, saveCommission, findContractProperties, findContacts } = useStore();
  const insets = useSafeAreaInsets();
  const chrome = useChrome();
  const toast = useToast();
  const [form, setForm] = useState<CommissionForm | null>(null);
  const [values, setValues] = useState<CommissionValues | null>(null);
  const [labels, setLabels] = useState<{ property: string | null; contact: string | null }>({ property: null, contact: null });
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const lock = useRef(saveLock()).current;

  const load = useCallback(() => {
    setProblem(null);
    fetchCommissionForm({ id: params.id ?? null, contractId: params.contractId ?? null, propertyId: params.propertyId ?? null })
      .then((answer) => {
        setForm(answer);
        setValues(answer.values);
        setLabels({ property: answer.propertyLabel, contact: answer.contactLabel });
      })
      .catch((error: unknown) => setProblem(resultsLoadProblem(error, "form")));
  }, [params.id, params.contractId, params.propertyId, fetchCommissionForm]);
  useEffect(load, [load]);

  const set = <K extends keyof CommissionValues>(key: K, value: CommissionValues[K]) => {
    setValues((was) => (was ? { ...was, [key]: value } : was));
    setFailed(null);
  };
  const findContactChoices = useCallback(async (q: string) => (await findContacts(q)).map((contact) => ({ id: contact.id, label: contact.name })), [findContacts]);

  const save = () => {
    if (!form || !values) return;
    const ready = commissionSaveInput(form, values);
    if ("problem" in ready) {
      setFailed(ready.problem);
      return;
    }
    // One request at a time, and a new commission travels with the key the CRM gave this form: sent twice, it is saved once.
    if (!lock.take()) return;
    setSaving(true);
    setFailed(null);
    saveCommission(ready.input)
      .then((answer) => {
        success();
        toast.show({ message: answer.message });
        router.back();
      })
      .catch((error: unknown) => {
        lock.free();
        setSaving(false);
        setFailed(ownerActionProblem(error, "Comisionul nu a putut fi salvat. Încearcă din nou."));
      });
  };

  const text = (key: TextKey, label: string, props: Omit<TextInputProps, "value" | "onChangeText"> = {}) =>
    values ? (
      <Field label={label}>
        <Input value={values[key]} onChangeText={(value) => set(key, value)} accessibilityLabel={label} placeholderTextColor={chrome.placeholder} className="bg-card text-[16px] leading-[22px]" {...props} />
      </Field>
    ) : null;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>{form?.title ?? COMMISSION_ADD}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={load} />
      ) : !form || !values ? (
        <View accessibilityLabel="Se încarcă formularul" className="gap-[14px] px-[20px] pt-[12px]">
          {[0, 1, 2, 3, 4].map((i) => (
            <View key={i} className="h-[52px] rounded-[14px] bg-card" />
          ))}
        </View>
      ) : (
        <>
          <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 14 }]}>
            {form.isAdmin ? (
              <Field label="Agent">
                <Choices label="Agent" options={form.choices.agents} value={values.agentId} onChange={(value) => set("agentId", value)} />
              </Field>
            ) : null}
            <DateField label="Data tranzacției" value={dayDate(values.transactionDate)} onChange={(date) => set("transactionDate", isoDay(date))} />
            <Field label="Tip tranzacție">
              <Choices label="Tip tranzacție" options={form.choices.kinds} value={values.transactionKind} onChange={(value) => set("transactionKind", value)} />
            </Field>
            <Field label="Tip proprietate">
              <Choices label="Tip proprietate" options={form.choices.types} value={values.propertyType} onChange={(value) => set("propertyType", value)} />
            </Field>
            <SearchPick
              label="Proprietate din portofoliu (opțional)"
              chosen={values.propertyId ? (labels.property ?? "Proprietate aleasă") : null}
              placeholder="Titlu sau referință"
              search={findContractProperties}
              onPick={(item) => {
                set("propertyId", item.id);
                setLabels((was) => ({ ...was, property: item.label }));
              }}
              onClear={() => set("propertyId", null)}
            />
            <SearchPick
              label="Client din Contacte (opțional)"
              chosen={values.contactId ? (labels.contact ?? "Client ales") : null}
              placeholder="Nume, telefon sau email"
              search={findContactChoices}
              onPick={(item) => {
                set("contactId", item.id);
                setLabels((was) => ({ ...was, contact: item.label }));
              }}
              onClear={() => set("contactId", null)}
            />
            {values.propertyId ? null : text("locationText", "Adresă / zonă", { maxLength: 300 })}
            {text("transactionValue", "Valoarea tranzacției", { keyboardType: "decimal-pad" })}
            <Field label="Moneda">
              <Choices label="Moneda" options={form.choices.currencies} value={values.currency} onChange={(value) => set("currency", value)} />
            </Field>
            {text("agencyCommission", "Comision încasat de agenție", { keyboardType: "decimal-pad" })}
            {text("agentAmount", "Suma agentului", { keyboardType: "decimal-pad" })}
            <Field label="Cine plătește">
              <Choices label="Cine plătește" options={form.choices.payers} value={values.payer} onChange={(value) => set("payer", value)} />
            </Field>
            <Field label="Stare">
              <Choices label="Stare" options={form.choices.statuses} value={values.status} onChange={(value) => set("status", value)} />
            </Field>
            {values.status === "collected" ? <DateField label="Data încasării" value={dayDate(values.collectedAt)} onChange={(date) => set("collectedAt", isoDay(date))} /> : null}
            {text("notes", "Note", { multiline: true, textAlignVertical: "top", maxLength: 4000, className: "min-h-[110px] bg-card text-[16px] leading-[22px]" })}
            <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">Sumele se scriu de mână; nu se calculează procente. Cursul BNR din ziua tranzacției se păstrează pe comision.</Text>
          </ScrollView>
          <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
            <ToastLift />
            {failed ? (
              <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
                {failed}
              </Text>
            ) : null}
            <Button className="min-h-[52px]" disabled={saving} onPress={save}>
              {saving ? COMMISSION_SAVING : COMMISSION_SAVE}
            </Button>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}
