import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices, Field } from "@/components/app/Choices";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Toggle } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { CONSENT_LABEL, CONSENT_METHODS, type ConsentMethod, CONTACT_SOURCES, CONTACT_TYPES, type ContactFields, type ContactType } from "@/lib/clients";
import { success } from "@/lib/haptics";
import { splitName } from "@/lib/inbox";
import { problemText, useStore } from "@/lib/store";
import { space } from "@/lib/theme";

const SOURCES = CONTACT_SOURCES.map((value) => ({ value, label: value }));

export default function ContactFormScreen() {
  const { id, phone: givenPhone, name: givenName } = useLocalSearchParams<{ id?: string; phone?: string; name?: string }>();
  // Opened from a WhatsApp conversation with an unknown number: the name and number come filled in.
  const given = splitName(givenName);
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const existing = id ? store.contactDetail(id) : undefined;
  const { loadContact } = store;
  const filled = useRef(false);

  const [firstName, setFirstName] = useState(given.first);
  const [lastName, setLastName] = useState(given.last);
  const [type, setType] = useState<ContactType>("buyer");
  const [phone, setPhone] = useState(givenPhone ?? "");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [source, setSource] = useState("");
  const [notes, setNotes] = useState("");
  const [consent, setConsent] = useState(false);
  const [method, setMethod] = useState<ConsentMethod | null>(null);
  const [problems, setProblems] = useState<{ name?: string; method?: string }>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (id && !existing) loadContact(id).catch((error: unknown) => setProblem(problemText(error, "Contactul nu a putut fi încărcat.")));
  }, [existing, id, loadContact]);

  // The saved values fill the form once; what the agent types afterwards stays.
  useEffect(() => {
    if (!existing || filled.current) return;
    filled.current = true;
    setFirstName(existing.firstName);
    setLastName(existing.lastName);
    if (existing.type !== "__unknown__") setType(existing.type);
    setPhone(existing.phone ?? "");
    setEmail(existing.email ?? "");
    setCompany(existing.company ?? "");
    setSource(existing.source ?? "");
    setNotes(existing.notes);
    setConsent(existing.consent);
    setMethod(CONSENT_METHODS.find((m) => m.value === existing.consentMethod)?.value ?? null);
  }, [existing]);

  const save = () => {
    if (saving) return;
    const consentChanged = consent !== (existing?.consent ?? false);
    const found = {
      ...(firstName.trim() || lastName.trim() || company.trim() ? {} : { name: "Scrie numele contactului ca să-l poți salva." }),
      ...(consent && consentChanged && !method ? { method: "Alege modul în care clientul și-a dat acordul." } : {}),
    };
    setProblems(found);
    if (found.name || found.method) return;
    const fields: ContactFields = {
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      // A type this version does not know stays as the CRM has it.
      ...(existing?.type === "__unknown__" ? {} : { type }),
      phone: phone.trim(),
      email: email.trim(),
      company: company.trim(),
      source: source.trim(),
      notes: notes.trim(),
      ...(consentChanged ? { consent, ...(consent && method ? { consentMethod: method } : {}) } : {}),
    };
    setSaving(true);
    setProblem(null);
    store
      .saveContact(id ?? null, fields)
      .then((saved) => {
        success();
        if (id) router.back();
        else router.replace(`/contact/${saved.id}`);
        toast.show({ message: id ? "Contact salvat" : "Contact adăugat" });
      })
      .catch((error: unknown) => {
        setProblem(problemText(error, "Contactul nu a putut fi salvat. Verifică internetul și încearcă din nou."));
        setSaving(false);
      });
  };

  if (id && !existing) {
    return (
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title: "Editează contactul" }} />
        {problem ? <Text className="m-margin font-ms text-destructive">{problem}</Text> : <SkeletonRows className="mt-group" count={5} />}
      </View>
    );
  }

  return (
    <ScrollView
      className="bg-background"
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={{ padding: space.margin, paddingBottom: insets.bottom + space.group, gap: space.item }}
    >
      <Stack.Screen options={{ title: id ? "Editează contactul" : "Contact nou" }} />
      <Field label="Prenume" problem={problems.name}>
        <Input
          autoFocus={!id}
          value={firstName}
          onChangeText={(text) => {
            setFirstName(text);
            setProblems((p) => ({ ...p, name: undefined }));
          }}
          placeholder="Prenumele clientului"
          accessibilityLabel="Prenume"
          textContentType="givenName"
          autoCapitalize="words"
        />
      </Field>
      <Field label="Nume">
        <Input value={lastName} onChangeText={setLastName} placeholder="Numele de familie" accessibilityLabel="Nume" textContentType="familyName" autoCapitalize="words" />
      </Field>
      <Field label="Tip">
        <Choices label="Tip" options={CONTACT_TYPES} value={type} onChange={setType} />
      </Field>
      <Field label="Telefon">
        <Input value={phone} onChangeText={setPhone} placeholder="07xx xxx xxx" accessibilityLabel="Telefon" keyboardType="phone-pad" textContentType="telephoneNumber" />
      </Field>
      <Field label="Email">
        <Input value={email} onChangeText={setEmail} placeholder="nume@exemplu.ro" accessibilityLabel="Email" keyboardType="email-address" textContentType="emailAddress" autoCapitalize="none" autoCorrect={false} />
      </Field>
      <Field label="Companie">
        <Input value={company} onChangeText={setCompany} placeholder="Opțional" accessibilityLabel="Companie" textContentType="organizationName" />
      </Field>
      <Field label="Sursă">
        <Choices label="Sursă" options={SOURCES} value={SOURCES.some((s) => s.value === source) ? source : null} onChange={setSource} />
        <Input value={source} onChangeText={setSource} placeholder="Altă sursă" accessibilityLabel="Altă sursă" className="mt-stack" />
      </Field>
      <View className="rounded-card bg-card p-inset">
        <Toggle
          label={CONSENT_LABEL}
          value={consent}
          onChange={(value) => {
            setConsent(value);
            setProblems((p) => ({ ...p, method: undefined }));
          }}
        />
        {consent ? (
          <View className="mt-item">
            <Field label="Cum și-a dat acordul" problem={problems.method}>
              <Choices
                label="Cum și-a dat acordul"
                options={CONSENT_METHODS}
                value={method}
                onChange={(value) => {
                  setMethod(value);
                  setProblems((p) => ({ ...p, method: undefined }));
                }}
              />
            </Field>
          </View>
        ) : existing?.consent ? (
          <Text variant="caption" className="mt-stack text-[15px] leading-[20px]">
            La salvare se înregistrează că acordul a fost retras.
          </Text>
        ) : null}
      </View>
      <Field label="Notițe">
        <Input value={notes} onChangeText={setNotes} placeholder="Opțional" accessibilityLabel="Notițe" multiline className="min-h-[88px]" textAlignVertical="top" />
      </Field>
      {problem ? <Text className="font-m text-[15px] leading-[20px] text-destructive">{problem}</Text> : null}
      <Button className="mt-stack min-h-[52px]" onPress={save} disabled={saving}>
        {saving ? "Se salvează…" : id ? "Salvează" : "Salvează contactul"}
      </Button>
    </ScrollView>
  );
}
