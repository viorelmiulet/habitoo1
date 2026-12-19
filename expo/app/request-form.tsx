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
import {
  parseAmount,
  PROPERTY_TYPES,
  REQUEST_KINDS,
  REQUEST_PRIORITIES,
  type RequestFields,
  type RequestKind,
  type RequestPriority,
  splitList,
} from "@/lib/clients";
import { success } from "@/lib/haptics";
import { problemText, useStore } from "@/lib/store";
import { space } from "@/lib/theme";

const CURRENCIES = [
  { value: "EUR" as const, label: "€" },
  { value: "RON" as const, label: "lei" },
  { value: "USD" as const, label: "$" },
];
type Currency = (typeof CURRENCIES)[number]["value"];

const text = (value: number | null) => (value === null ? "" : String(value));
const count = (value: string) => {
  const parsed = parseAmount(value);
  return parsed === null ? null : Math.min(parsed, 50);
};

export default function RequestFormScreen() {
  const { id, contactId } = useLocalSearchParams<{ id?: string; contactId?: string }>();
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const existing = id ? store.requestDetail(id) : undefined;
  const contact = existing?.contact ?? (contactId ? store.contactDetail(contactId) : undefined);
  const { loadRequest } = store;
  const filled = useRef(false);

  const [kind, setKind] = useState<RequestKind>("buy");
  const [propertyType, setPropertyType] = useState<string | null>("apartment");
  const [budgetMin, setBudgetMin] = useState("");
  const [budgetMax, setBudgetMax] = useState("");
  const [currency, setCurrency] = useState<Currency>("EUR");
  const [roomsMin, setRoomsMin] = useState("");
  const [roomsMax, setRoomsMax] = useState("");
  const [surfaceMin, setSurfaceMin] = useState("");
  const [areas, setAreas] = useState("");
  const [cities, setCities] = useState("");
  const [furnished, setFurnished] = useState(false);
  const [parking, setParking] = useState(false);
  const [balcony, setBalcony] = useState(false);
  const [priority, setPriority] = useState<RequestPriority>("medium");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (id && !existing) loadRequest(id).catch((error: unknown) => setProblem(problemText(error, "Cererea nu a putut fi încărcată.")));
  }, [existing, id, loadRequest]);

  // The saved values fill the form once; what the agent types afterwards stays.
  useEffect(() => {
    if (!existing || filled.current) return;
    filled.current = true;
    if (existing.kind !== "__unknown__") setKind(existing.kind);
    setPropertyType(existing.propertyType);
    setBudgetMin(text(existing.budgetMin));
    setBudgetMax(text(existing.budgetMax));
    setCurrency(CURRENCIES.find((c) => c.value === existing.currency)?.value ?? "EUR");
    setRoomsMin(text(existing.roomsMin));
    setRoomsMax(text(existing.roomsMax));
    setSurfaceMin(text(existing.surfaceMin));
    setAreas(existing.areas.join(", "));
    setCities(existing.cities.join(", "));
    setFurnished(existing.furnished);
    setParking(existing.wantsParking);
    setBalcony(existing.wantsBalcony);
    setPriority(REQUEST_PRIORITIES.find((p) => p.value === existing.priority)?.value ?? "medium");
    setTitle(existing.title);
    setNotes(existing.notes);
  }, [existing]);

  const save = () => {
    if (saving) return;
    const min = parseAmount(budgetMin);
    const max = parseAmount(budgetMax);
    if (min !== null && max !== null && min > max) {
      setProblem("Bugetul minim este mai mare decât cel maxim.");
      return;
    }
    const fields: RequestFields = {
      // A kind this version does not know stays as the CRM has it.
      ...(existing?.kind === "__unknown__" ? {} : { kind }),
      propertyType,
      budgetMin: min,
      budgetMax: max,
      currency,
      roomsMin: count(roomsMin),
      roomsMax: count(roomsMax),
      surfaceMin: parseAmount(surfaceMin),
      areas: splitList(areas),
      cities: splitList(cities),
      furnished,
      wantsParking: parking,
      wantsBalcony: balcony,
      // A priority the CRM keeps in its own words is not overwritten unless the agent picks one.
      ...(existing && !REQUEST_PRIORITIES.some((p) => p.value === existing.priority) && priority === "medium" ? {} : { priority }),
      // Without a title the CRM names the request from its criteria.
      ...(title.trim() ? { title: title.trim() } : {}),
      notes: notes.trim(),
      ...(!id && contactId ? { contactId } : {}),
    };
    setSaving(true);
    setProblem(null);
    store
      .saveRequest(id ?? null, fields)
      .then((saved) => {
        success();
        if (id) router.back();
        else router.replace(`/request/${saved.id}`);
        toast.show({ message: id ? "Cerere salvată" : "Cerere adăugată" });
      })
      .catch((error: unknown) => {
        setProblem(problemText(error, "Cererea nu a putut fi salvată. Verifică internetul și încearcă din nou."));
        setSaving(false);
      });
  };

  if (id && !existing) {
    return (
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title: "Editează cererea" }} />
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
      <Stack.Screen options={{ title: id ? "Editează cererea" : "Cerere nouă" }} />
      {contact ? (
        <Text variant="caption" className="text-[15px] leading-[20px]">
          Pentru {contact.name}
        </Text>
      ) : null}
      <Field label="Ce vrea">
        <Choices label="Ce vrea" options={REQUEST_KINDS} value={kind} onChange={setKind} />
      </Field>
      <Field label="Tip de proprietate">
        <Choices label="Tip de proprietate" options={PROPERTY_TYPES} value={propertyType} onChange={setPropertyType} />
      </Field>
      <Field label="Buget">
        <View className="flex-row gap-stack">
          <Input className="flex-1" value={budgetMin} onChangeText={setBudgetMin} placeholder="De la" accessibilityLabel="Buget minim" keyboardType="number-pad" />
          <Input className="flex-1" value={budgetMax} onChangeText={setBudgetMax} placeholder="Până la" accessibilityLabel="Buget maxim" keyboardType="number-pad" />
        </View>
        <Choices label="Monedă" className="mt-stack" options={CURRENCIES} value={currency} onChange={setCurrency} />
      </Field>
      <Field label="Camere">
        <View className="flex-row gap-stack">
          <Input className="flex-1" value={roomsMin} onChangeText={setRoomsMin} placeholder="Cel puțin" accessibilityLabel="Număr minim de camere" keyboardType="number-pad" />
          <Input className="flex-1" value={roomsMax} onChangeText={setRoomsMax} placeholder="Cel mult" accessibilityLabel="Număr maxim de camere" keyboardType="number-pad" />
        </View>
      </Field>
      <Field label="Suprafață minimă (mp)">
        <Input value={surfaceMin} onChangeText={setSurfaceMin} placeholder="Opțional" accessibilityLabel="Suprafață minimă" keyboardType="number-pad" />
      </Field>
      <Field label="Zone">
        <Input value={areas} onChangeText={setAreas} placeholder="De exemplu: Titan, Dristor" accessibilityLabel="Zone" autoCapitalize="words" />
      </Field>
      <Field label="Localități">
        <Input value={cities} onChangeText={setCities} placeholder="De exemplu: București" accessibilityLabel="Localități" autoCapitalize="words" />
      </Field>
      <View className="rounded-card bg-card px-inset py-stack">
        <Toggle label="Mobilat" value={furnished} onChange={setFurnished} />
        <View className="h-hairline bg-border" />
        <Toggle label="Loc de parcare" value={parking} onChange={setParking} />
        <View className="h-hairline bg-border" />
        <Toggle label="Balcon" value={balcony} onChange={setBalcony} />
      </View>
      <Field label="Prioritate">
        <Choices label="Prioritate" options={REQUEST_PRIORITIES} value={priority} onChange={setPriority} />
      </Field>
      <Field label="Titlu">
        <Input value={title} onChangeText={setTitle} placeholder="Opțional — se completează din criterii" accessibilityLabel="Titlu" />
      </Field>
      <Field label="Notițe">
        <Input value={notes} onChangeText={setNotes} placeholder="Opțional" accessibilityLabel="Notițe" multiline className="min-h-[88px]" textAlignVertical="top" />
      </Field>
      {problem ? <Text className="font-m text-[15px] leading-[20px] text-destructive">{problem}</Text> : null}
      <Button className="mt-stack min-h-[52px]" onPress={save} disabled={saving}>
        {saving ? "Se salvează…" : id ? "Salvează" : "Salvează cererea"}
      </Button>
    </ScrollView>
  );
}
