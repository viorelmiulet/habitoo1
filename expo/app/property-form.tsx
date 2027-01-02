import { router, Stack, useLocalSearchParams } from "expo-router";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices, Field } from "@/components/app/Choices";
import { Icon } from "@/components/app/Icon";
import { LoadError } from "@/components/app/LoadError";
import { SectionTitle } from "@/components/app/SectionTitle";
import { SkeletonBlock } from "@/components/app/Skeleton";
import { Toggle } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import type { Contact } from "@/lib/clients";
import { success, tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import {
  cleanFields,
  CURRENCIES,
  emptyFields,
  type FieldProblems,
  fieldProblems,
  fieldsFromForm,
  FLOOR_LABELS,
  floorNeedsNumber,
  LAND_TYPES,
  type LocalityChoice,
  numberText,
  parseNumber,
  PLUS_VAT_OFF,
  PLUS_VAT_ON,
  plusVatPlacement,
  PROPERTY_TYPES,
  type PropertyFields,
  STREET_SURFACES,
} from "@/lib/listing";
import { PLUS_VAT_LABEL } from "@/lib/schedule";
import { problemText, useStore } from "@/lib/store";
import { space, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

const FLOOR_CHOICES = FLOOR_LABELS.map((label) => ({ value: label as string, label }));
const LAND_CHOICES = LAND_TYPES.map((label) => ({ value: label as string, label }));

type NumberKey = "salePrice" | "rentPrice" | "rooms" | "bathrooms" | "usableSurface" | "landSurface" | "floor" | "buildingFloors" | "buildYear" | "streetFrontage";
const WHOLE: ReadonlySet<NumberKey> = new Set(["rooms", "bathrooms", "floor", "buildingFloors", "buildYear"]);

/** Add a property or change one: the same fields and the same rules as the site's form. */
export default function PropertyFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { fetchPropertyForm, findLocalities, findContacts } = store;

  const [fields, setFields] = useState<PropertyFields>(emptyFields);
  // Numbers are kept as the agent types them, and read when the form is saved.
  const [numbers, setNumbers] = useState<Partial<Record<NumberKey, string>>>({});
  const [ownerName, setOwnerName] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(!id);
  const [loadProblem, setLoadProblem] = useState<string | null>(null);
  const [problems, setProblems] = useState<FieldProblems>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pickFloor, setPickFloor] = useState(false);
  const [placeQuery, setPlaceQuery] = useState<string | null>(null);
  const [places, setPlaces] = useState<LocalityChoice[]>([]);
  const [ownerQuery, setOwnerQuery] = useState<string | null>(null);
  const [owners, setOwners] = useState<Contact[]>([]);
  const turn = useRef(0);
  const ownerTurn = useRef(0);

  const load = useCallback(() => {
    if (!id) return;
    setLoadProblem(null);
    fetchPropertyForm(id)
      .then((form) => {
        const saved = fieldsFromForm(form);
        setFields(saved);
        setNumbers({});
        setOwnerName(form.ownerName);
        setLoaded(true);
      })
      .catch((error: unknown) => setLoadProblem(problemText(error, "Formularul proprietății nu a putut fi încărcat.")));
    // The saved values fill the form once; what the agent changes afterwards stays.
  }, [id, fetchPropertyForm]);

  useEffect(load, [load]);

  // The CRM searches the official list of localities a moment after the agent stops typing.
  useEffect(() => {
    if (placeQuery === null || placeQuery.trim().length < 2) {
      setPlaces([]);
      return;
    }
    const mine = ++turn.current;
    const timer = setTimeout(() => {
      findLocalities(placeQuery.trim())
        .then((list) => {
          if (mine === turn.current) setPlaces(list.slice(0, 8));
        })
        .catch(() => undefined);
    }, 300);
    return () => clearTimeout(timer);
  }, [placeQuery, findLocalities]);

  useEffect(() => {
    if (ownerQuery === null) return;
    const mine = ++ownerTurn.current;
    const timer = setTimeout(() => {
      findContacts(ownerQuery)
        .then((list) => {
          if (mine === ownerTurn.current) setOwners(list.slice(0, 8));
        })
        .catch(() => undefined);
    }, 300);
    return () => clearTimeout(timer);
  }, [ownerQuery, findContacts]);

  const set = <K extends keyof PropertyFields>(key: K, value: PropertyFields[K]) => {
    setFields((before) => ({ ...before, [key]: value }));
    setProblems({});
    setProblem(null);
  };

  // MA2: the „+ TVA” button, right beside the price it belongs to. Only the agent presses it.
  const plusVat = fields.pricePlusVat === true;
  const vatAt = plusVatPlacement(fields);
  const vatButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={PLUS_VAT_LABEL}
      accessibilityHint={plusVat ? PLUS_VAT_ON : PLUS_VAT_OFF}
      accessibilityState={{ selected: plusVat }}
      aria-pressed={plusVat}
      className={cn("min-h-[48px] min-w-[48px] flex-row items-center justify-center gap-[4px] rounded-control border px-[14px] active:opacity-70", plusVat ? "border-primary bg-primary" : "border-border bg-card")}
      onPress={() => {
        tick();
        set("pricePlusVat", !plusVat);
      }}
    >
      {plusVat ? <Icon name="check" size={16} weight={2.4} color={colors.primaryForeground} /> : null}
      <Text className={cn("font-mb text-[15px] leading-[20px]", plusVat ? "text-primary-foreground" : "text-foreground")}>{PLUS_VAT_LABEL}</Text>
    </Pressable>
  );

  const numberField = (key: NumberKey, label: string, placeholder: string, fieldProblem?: string, aside?: ReactNode) => (
    <Field label={label} problem={fieldProblem ?? null}>
      <View className="flex-row items-center gap-stack">
      <Input
        className="flex-1"
        value={numbers[key] ?? numberText(fields[key])}
        onChangeText={(text) => {
          setNumbers((before) => ({ ...before, [key]: text }));
          setProblems({});
          setProblem(null);
        }}
        placeholder={placeholder}
        accessibilityLabel={label}
        keyboardType={WHOLE.has(key) ? "number-pad" : "decimal-pad"}
      />
      {aside}
      </View>
    </Field>
  );

  const save = () => {
    if (saving) return;
    const typed: Partial<Record<NumberKey, number | null>> = {};
    for (const key of Object.keys(numbers) as NumberKey[]) {
      const value = parseNumber(numbers[key] ?? "");
      typed[key] = value === null ? null : WHOLE.has(key) ? Math.trunc(value) : value;
    }
    const ready = cleanFields({ ...fields, ...typed });
    const found = fieldProblems(ready);
    if (Object.keys(found).length > 0) {
      setProblems(found);
      setProblem("Completează câmpurile marcate ca să poți salva.");
      return;
    }
    setSaving(true);
    setProblem(null);
    store
      .saveProperty(id ?? null, ready)
      .then((saved) => {
        success();
        if (id) router.back();
        else router.replace(`/property/${saved}`);
        toast.show({ message: id ? "Proprietate salvată" : "Proprietate adăugată ca ciornă" });
      })
      .catch((error: unknown) => {
        setProblem(problemText(error, "Proprietatea nu a putut fi salvată. Verifică internetul și încearcă din nou."));
        setSaving(false);
      });
  };

  if (!loaded) {
    return (
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title: "Editează proprietatea" }} />
        {loadProblem ? <LoadError message={loadProblem} onRetry={load} /> : <SkeletonBlock className="m-margin h-[320px]" />}
      </View>
    );
  }

  const land = fields.propertyType === "land";
  const house = fields.propertyType === "house";

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <Stack.Screen options={{ title: id ? "Editează proprietatea" : "Proprietate nouă" }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group, gap: space.item }]}
      >
        <Field label="Tip proprietate">
          <Choices label="Tip proprietate" options={PROPERTY_TYPES} value={fields.propertyType} onChange={(value) => set("propertyType", value)} />
        </Field>

        <Field label="Titlu" problem={problems.title ?? null}>
          <Input value={fields.title} onChangeText={(text) => set("title", text)} placeholder="De exemplu: Apartament 2 camere, Titan" accessibilityLabel="Titlu" maxLength={200} />
        </Field>

        <SectionTitle className="mt-stack">Tranzacție</SectionTitle>
        <View className="rounded-card bg-card px-inset py-stack">
          <Toggle label="De vânzare" value={fields.forSale} onChange={(value) => set("forSale", value)} />
          <View className="my-stack h-hairline bg-border" />
          <Toggle label="De închiriere" value={fields.forRent} onChange={(value) => set("forRent", value)} />
        </View>
        {problems.transaction ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-destructive">{problems.transaction}</Text> : null}
        {fields.forSale ? (
          <>
            {numberField("salePrice", fields.forRent ? "Preț vânzare" : "Preț", "De exemplu: 85 000", problems.salePrice, vatAt === "sale" ? vatButton : undefined)}
            <Choices label="Monedă vânzare" options={CURRENCIES} value={fields.saleCurrency} onChange={(value) => set("saleCurrency", value)} />
          </>
        ) : null}
        {fields.forRent ? (
          <>
            {numberField("rentPrice", fields.forSale ? "Preț închiriere, pe lună" : "Preț, pe lună", "De exemplu: 500", problems.rentPrice, vatAt === "rent" ? vatButton : undefined)}
            <Choices label="Monedă închiriere" options={CURRENCIES} value={fields.rentCurrency} onChange={(value) => set("rentCurrency", value)} />
          </>
        ) : null}

        <SectionTitle className="mt-stack">Localizare</SectionTitle>
        <Field label="Localitate">
          <View className="min-h-[52px] flex-row items-center justify-between gap-item rounded-card bg-card px-inset">
            <Text className="flex-1 font-ms" numberOfLines={2}>
              {fields.locality ? [fields.locality.name, fields.locality.county].filter(Boolean).join(", ") : "Nealeasă"}
            </Text>
            <Button variant="ghost" onPress={() => setPlaceQuery((open) => (open === null ? "" : null))}>
              {placeQuery === null ? (fields.locality ? "Schimbă" : "Alege") : "Gata"}
            </Button>
          </View>
          {placeQuery !== null ? (
            <View className="mt-stack gap-stack">
              <Input value={placeQuery} onChangeText={setPlaceQuery} placeholder="Caută localitatea" accessibilityLabel="Caută localitatea" autoCorrect={false} autoFocus />
              {places.length > 0 ? (
                <View className="overflow-hidden rounded-card bg-card">
                  {places.map((place, i) => (
                    <View key={`${place.sirutaCode ?? place.label}`}>
                      {i > 0 ? <View className="ml-inset h-hairline bg-border" /> : null}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={place.label}
                        className="min-h-[48px] justify-center px-inset py-stack active:bg-secondary"
                        onPress={() => {
                          const { label: _label, ...locality } = place;
                          set("locality", locality);
                          setPlaceQuery(null);
                        }}
                      >
                        <Text className="font-ms">{place.label}</Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              ) : placeQuery.trim().length >= 2 ? (
                <Text variant="caption">Nicio localitate găsită încă.</Text>
              ) : null}
            </View>
          ) : null}
        </Field>
        <Field label="Zonă / cartier">
          <Input value={fields.district} onChangeText={(text) => set("district", text)} placeholder="De exemplu: Titan" accessibilityLabel="Zonă sau cartier" />
        </Field>
        <Field label="Adresă">
          <Input value={fields.address} onChangeText={(text) => set("address", text)} placeholder="Stradă și număr" accessibilityLabel="Adresă" textContentType="fullStreetAddress" />
        </Field>

        <SectionTitle className="mt-stack">Detalii</SectionTitle>
        {land ? (
          <>
            {numberField("landSurface", "Suprafață teren (m²)", "De exemplu: 500")}
            <Field label="Tip teren" problem={problems.landType ?? null}>
              <Choices label="Tip teren" options={LAND_CHOICES} value={fields.landType} onChange={(value) => set("landType", value)} />
            </Field>
            {numberField("streetFrontage", "Front stradal (m)", "De exemplu: 18", problems.streetFrontage)}
            <Field label="Amenajare stradă" problem={problems.streetSurface ?? null}>
              <Choices label="Amenajare stradă" options={STREET_SURFACES} value={fields.streetSurface} onChange={(value) => set("streetSurface", value)} />
            </Field>
          </>
        ) : (
          <>
            {numberField("rooms", "Camere", "De exemplu: 2")}
            {numberField("bathrooms", "Băi", "De exemplu: 1")}
            {numberField("usableSurface", "Suprafață utilă (m²)", "De exemplu: 54")}
            {house ? numberField("landSurface", "Suprafață teren (m²)", "De exemplu: 300") : null}
            <Field label="Etaj">
              <View className="min-h-[52px] flex-row items-center justify-between gap-item rounded-card bg-card px-inset">
                <Text className="flex-1 font-ms">{fields.floorLabel ?? "Nesetat"}</Text>
                <Button variant="ghost" onPress={() => setPickFloor((open) => !open)}>
                  {pickFloor ? "Gata" : fields.floorLabel ? "Schimbă" : "Alege"}
                </Button>
              </View>
              {pickFloor ? <Choices className="mt-stack" label="Etaj" options={FLOOR_CHOICES} value={fields.floorLabel} onChange={(value) => set("floorLabel", value)} /> : null}
            </Field>
            {floorNeedsNumber(fields.floorLabel) ? numberField("floor", "Număr etaj", "De exemplu: 11", problems.floor) : null}
            {numberField("buildingFloors", "Etaje clădire", "De exemplu: 10")}
            {numberField("buildYear", "An construcție", "De exemplu: 2019")}
          </>
        )}

        <SectionTitle className="mt-stack">Descriere</SectionTitle>
        <Field label="Descriere">
          <Input value={fields.description} onChangeText={(text) => set("description", text)} placeholder="Ce vede clientul în anunț" accessibilityLabel="Descriere" multiline className="min-h-[140px]" textAlignVertical="top" />
        </Field>
        <Field label="Note interne">
          <Input value={fields.internalNotes} onChangeText={(text) => set("internalNotes", text)} placeholder="Doar pentru agenție" accessibilityLabel="Note interne" multiline className="min-h-[88px]" textAlignVertical="top" />
        </Field>
        <Field label="Comision">
          <Input value={fields.commission} onChangeText={(text) => set("commission", text)} placeholder="De exemplu: 2%" accessibilityLabel="Comision" />
        </Field>

        <Field label="Proprietar">
          <View className="min-h-[52px] flex-row items-center justify-between gap-item rounded-card bg-card px-inset">
            <Text className="flex-1 font-ms" numberOfLines={1}>
              {fields.ownerContactId ? (ownerName ?? "Proprietar ales") : "Niciunul"}
            </Text>
            {fields.ownerContactId && ownerQuery === null ? (
              <Button
                variant="ghost"
                onPress={() => {
                  set("ownerContactId", null);
                  setOwnerName(null);
                }}
              >
                Scoate
              </Button>
            ) : null}
            <Button variant="ghost" onPress={() => setOwnerQuery((open) => (open === null ? "" : null))}>
              {ownerQuery === null ? (fields.ownerContactId ? "Schimbă" : "Alege") : "Gata"}
            </Button>
          </View>
          {ownerQuery !== null ? (
            <View className="mt-stack gap-stack">
              <Input value={ownerQuery} onChangeText={setOwnerQuery} placeholder="Caută un contact după nume sau telefon" accessibilityLabel="Caută un contact" autoCorrect={false} />
              {owners.length > 0 ? (
                <View className="overflow-hidden rounded-card bg-card">
                  {owners.map((owner, i) => (
                    <View key={owner.id}>
                      {i > 0 ? <View className="ml-inset h-hairline bg-border" /> : null}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={owner.name}
                        className="min-h-[48px] justify-center px-inset py-stack active:bg-secondary"
                        onPress={() => {
                          set("ownerContactId", owner.id);
                          setOwnerName(owner.name);
                          setOwnerQuery(null);
                        }}
                      >
                        <Text className="font-ms">{owner.name}</Text>
                        {owner.phone ? <Text variant="caption">{owner.phone}</Text> : null}
                      </Pressable>
                    </View>
                  ))}
                </View>
              ) : (
                <Text variant="caption">Niciun contact găsit. Contactele se adaugă din Clienți.</Text>
              )}
            </View>
          ) : null}
        </Field>

        {problem ? <Text className="font-m text-[15px] leading-[20px] text-destructive">{problem}</Text> : null}
        <Button className="mt-stack min-h-[52px]" onPress={save} disabled={saving}>
          {saving ? "Se salvează…" : id ? "Salvează" : "Salvează proprietatea"}
        </Button>
        {id ? null : (
          <Text variant="caption" className="text-center">
            Se salvează ca ciornă. Pozele și publicarea pe portaluri se adaugă din fișa proprietății.
          </Text>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
