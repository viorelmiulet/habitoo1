import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import { FlatList, Linking, Pressable, View } from "react-native";

import { Choices, Field } from "@/components/app/Choices";
import { Tick } from "@/components/app/ContractParts";
import { Icon } from "@/components/app/Icon";
import { SearchField } from "@/components/app/SearchField";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import {
  type ContractForm,
  type DocType,
  digits,
  fieldBadge,
  type IdentityScan,
  inventoryCount,
  type InventoryItem,
  namedItems,
  type NewContract,
  newInventoryItem,
  type PartyField,
  type PartyKey,
  partyInfo,
  partyOf,
  type StepKey,
  STEP_TITLES,
  stepLabel,
} from "@/lib/contract-new";
import { tick } from "@/lib/haptics";
import { canReadIdPhotos, type IdPhoto, type IdPhotoSource, takeIdPhoto } from "@/lib/id-photo";
import { askForCamera, cameraAccess, canUseCamera } from "@/lib/photo-pick";
import { problemText, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** Where the agent is: „Pasul 2 din 7”, the step's name and a bar per step. */
export function StepHeader({ steps, index }: { steps: readonly StepKey[]; index: number }) {
  return (
    <View className="gap-[8px]" accessibilityRole="header" accessibilityLabel={`${stepLabel(steps, index)}: ${STEP_TITLES[steps[index]!]}`}>
      <View className="flex-row gap-[4px]">
        {steps.map((step, i) => (
          <View key={step} className={cn("h-[4px] flex-1 rounded-full", i <= index ? "bg-brass-text" : "bg-secondary")} />
        ))}
      </View>
      <Text className="font-ms text-[13px] leading-[18px] text-muted-foreground">{stepLabel(steps, index)}</Text>
      <Text className="font-mx tracking-[-0.6px] text-[24px] leading-[30px] text-foreground">{STEP_TITLES[steps[index]!]}</Text>
    </View>
  );
}

/** Something the agent should know: plain, a warning to act on, or what went wrong. */
export function Notice({ tone = "plain", children }: { tone?: "plain" | "warn" | "bad"; children: string }) {
  return (
    <View accessibilityRole={tone === "plain" ? undefined : "alert"} className="rounded-[16px] bg-card p-[14px]">
      <Text className={cn("font-ms text-[14px] leading-[20px]", tone === "bad" ? "text-destructive" : tone === "warn" ? "text-brass-text" : "text-muted-foreground")}>{children}</Text>
    </View>
  );
}

/** One choice out of a list, as rows of a card: the name, an optional line under it, and a mark on the chosen one. */
export function ChoiceRows<T extends string>({ label, options, value, onChange }: { label: string; options: readonly { value: T; label: string; detail?: string | null }[]; value: T | null; onChange: (value: T) => void }) {
  const colors = useThemeColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} className="overflow-hidden rounded-[20px] bg-card">
      {options.map((option, i) => {
        const selected = option.value === value;
        return (
          <View key={option.value}>
            {i > 0 ? <View className="ml-[16px] h-[1px] bg-border" /> : null}
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              aria-checked={selected}
              accessibilityLabel={option.detail ? `${option.label}. ${option.detail}` : option.label}
              onPress={() => {
                if (!selected) tick();
                onChange(option.value);
              }}
              className="min-h-[56px] flex-row items-center gap-[12px] px-[16px] py-[10px] active:opacity-70"
            >
              <View className="min-w-0 flex-1">
                <Text className={cn("text-[16px] leading-[22px] text-foreground", selected ? "font-mb" : "font-ms")}>{option.label}</Text>
                {option.detail ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{option.detail}</Text> : null}
              </View>
              <View className={cn("h-[24px] w-[24px] items-center justify-center rounded-full", selected ? "bg-primary" : "border-[1.5px] border-muted-foreground")}>
                {selected ? <Icon name="check" size={15} color={colors.primaryForeground} weight={2.6} /> : null}
              </View>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

/** A text field with its name; `badge` says what the reading of the ID thinks of it. */
export function TextField({
  label,
  value,
  onChange,
  placeholder,
  badge,
  reasons,
  keyboard,
  capitalize,
  multiline,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  badge?: "pending" | "verified" | null;
  reasons?: readonly string[];
  keyboard?: "default" | "number-pad" | "decimal-pad" | "email-address" | "phone-pad";
  capitalize?: "none" | "words" | "characters" | "sentences";
  multiline?: boolean;
  disabled?: boolean;
}) {
  const mark = badge === "pending" ? "de verificat" : badge === "verified" ? "verificat" : null;
  return (
    <Field label={mark ? `${label} · ${mark}` : label} problem={reasons?.length ? reasons.join(" · ") : null}>
      <Input
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        accessibilityLabel={mark ? `${label}, ${mark}` : label}
        keyboardType={keyboard ?? "default"}
        autoCapitalize={capitalize ?? (keyboard === "email-address" ? "none" : "sentences")}
        autoCorrect={false}
        multiline={multiline}
        editable={!disabled}
        className={cn("text-[16px]", badge === "pending" ? "border-[1.5px] border-brass" : "", disabled ? "opacity-50" : "")}
      />
    </Field>
  );
}

/** A full-height list to choose from, with a search field on top. It replaces the step while it is open. */
export function Picker<T extends { id: string; label: string; detail?: string | null }>({
  title,
  placeholder,
  load,
  isOn,
  onPick,
  onClose,
  none,
  doneLabel,
  emptyText,
}: {
  title: string;
  placeholder: string;
  load: (q: string) => Promise<T[]>;
  /** With several choices at once: which rows are ticked. The list then stays open until „Gata”. */
  isOn?: (row: T) => boolean;
  onPick: (row: T) => void;
  onClose: () => void;
  /** A first row that takes the choice off. */
  none?: { label: string; onPress: () => void };
  doneLabel?: string;
  emptyText: string;
}) {
  const colors = useThemeColors();
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<T[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const turn = useRef(0);
  const loader = useRef(load);
  loader.current = load;
  useEffect(() => {
    const mine = ++turn.current;
    const timer = setTimeout(
      () => {
        setProblem(null);
        loader.current(query)
          .then((found) => mine === turn.current && setRows(found))
          .catch((error: unknown) => mine === turn.current && setProblem(problemText(error, "Lista nu a putut fi încărcată. Încearcă din nou.")));
      },
      query ? 400 : 0,
    );
    return () => clearTimeout(timer);
  }, [query]);
  return (
    <View className="flex-1 gap-[10px]">
      <View className="flex-row items-center justify-between gap-[12px]">
        <Text accessibilityRole="header" className="min-w-0 flex-1 font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-foreground">
          {title}
        </Text>
        <Pressable accessibilityRole="button" onPress={onClose} className="min-h-[44px] min-w-[44px] items-center justify-center px-[6px] active:opacity-70">
          <Text className="font-mb text-[15px] leading-[21px] text-brass-text">{doneLabel ?? "Renunță"}</Text>
        </Pressable>
      </View>
      <SearchField value={query} onChangeText={setQuery} placeholder={placeholder} accessibilityLabel={placeholder} />
      {problem ? <Notice tone="bad">{problem}</Notice> : null}
      <FlatList
        data={rows ?? []}
        keyExtractor={(row) => row.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListHeaderComponent={
          none ? (
            <Pressable accessibilityRole="button" onPress={none.onPress} className="mb-[8px] min-h-[52px] justify-center rounded-[16px] bg-card px-[16px] active:opacity-70">
              <Text className="font-ms text-[16px] leading-[22px] text-foreground">{none.label}</Text>
            </Pressable>
          ) : undefined
        }
        ListEmptyComponent={
          rows === null && !problem ? (
            <View accessibilityLabel="Se încarcă lista" className="gap-[8px]">
              {[0, 1, 2, 3].map((i) => (
                <View key={i} className="h-[52px] rounded-[16px] bg-muted" />
              ))}
            </View>
          ) : rows ? (
            <Text className="py-[20px] text-center font-m text-[14px] leading-[20px] text-muted-foreground">{emptyText}</Text>
          ) : undefined
        }
        ItemSeparatorComponent={Separator}
        renderItem={({ item }) => {
          const on = isOn?.(item) ?? false;
          return (
            <Pressable
              accessibilityRole={isOn ? "checkbox" : "button"}
              accessibilityState={isOn ? { checked: on } : undefined}
              aria-checked={isOn ? on : undefined}
              accessibilityLabel={item.detail ? `${item.label}, ${item.detail}` : item.label}
              onPress={() => {
                tick();
                onPick(item);
              }}
              className="min-h-[52px] flex-row items-center gap-[12px] rounded-[16px] bg-card px-[16px] py-[8px] active:opacity-70"
            >
              <View className="min-w-0 flex-1">
                <Text className="font-ms text-[16px] leading-[22px] text-foreground">{item.label}</Text>
                {item.detail ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{item.detail}</Text> : null}
              </View>
              {isOn ? (
                <View className={cn("h-[24px] w-[24px] items-center justify-center rounded-full", on ? "bg-primary" : "border-[1.5px] border-muted-foreground")}>
                  {on ? <Icon name="check" size={15} color={colors.primaryForeground} weight={2.6} /> : null}
                </View>
              ) : null}
            </Pressable>
          );
        }}
      />
    </View>
  );
}

function Separator() {
  return <View className="h-[8px]" />;
}

/** A row that opens a picker: what is chosen now, and that it can be changed. */
export function PickRow({ label, value, onPress, disabled }: { label: string; value: string; onPress: () => void; disabled?: boolean }) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}. Schimbă`}
      disabled={disabled}
      onPress={onPress}
      className="min-h-[60px] flex-row items-center gap-[12px] rounded-[18px] bg-card px-[16px] py-[10px] active:opacity-70"
      style={disabled ? { opacity: 0.5 } : undefined}
    >
      <View className="min-w-0 flex-1">
        <Text className="font-ms text-[13px] leading-[18px] text-muted-foreground">{label}</Text>
        <Text className="font-mb text-[16px] leading-[22px] text-foreground">{value}</Text>
      </View>
      <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
    </Pressable>
  );
}

const SIDES = ["Față", "Verso"] as const;

/**
 * Reading the ID: up to two photographs and, for a chip card, the address certificate. The photographs are text in
 * this component's memory only; they go when the reading succeeds, when they are taken off and when the party closes.
 */
function IdScan({ form, contactId, onRead }: { form: ContractForm; contactId: string | undefined; onRead: (scan: IdentityScan) => void }) {
  const store = useStore();
  const [photos, setPhotos] = useState<IdPhoto[]>([]);
  const [certificate, setCertificate] = useState<IdPhoto | null>(null);
  const [docType, setDocType] = useState<DocType | "auto">("auto");
  const [busy, setBusy] = useState<"photo" | "read" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [cameraNote, setCameraNote] = useState<{ state: "ask" | "denied"; what: "id" | "certificate" } | null>(null);
  const lock = useRef(false);

  const add = async (source: IdPhotoSource, what: "id" | "certificate") => {
    if (lock.current) return;
    lock.current = true;
    setBusy("photo");
    setProblem(null);
    try {
      const photo = await takeIdPhoto(source);
      if (photo) {
        if (what === "certificate") setCertificate(photo);
        else setPhotos((all) => [...all, photo].slice(0, 2));
      }
    } catch (error) {
      // `takeIdPhoto` throws only sentences written for the agent.
      setProblem(error instanceof Error ? error.message : "Fotografia nu a putut fi pregătită. Încearcă din nou.");
    } finally {
      lock.current = false;
      setBusy(null);
    }
  };

  const openCamera = async (what: "id" | "certificate") => {
    const access = await cameraAccess();
    if (access === "granted") return add("camera", what);
    setCameraNote({ state: access, what });
  };
  const continueToCamera = async () => {
    const what = cameraNote?.what ?? "id";
    setCameraNote(null);
    if (await askForCamera()) return add("camera", what);
    setCameraNote({ state: "denied", what });
  };

  const read = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy("read");
    setProblem(null);
    try {
      const scan = await store.scanContractIdentity({ images: photos, ...(certificate ? { certificate } : {}), ...(contactId ? { contactId } : {}), ...(docType === "auto" ? {} : { docType }) });
      if (!scan.read) {
        setProblem(scan.message ?? "Actul nu a putut fi citit. Încearcă din nou sau completează manual.");
        return;
      }
      // Read: the photographs are let go of at once.
      setPhotos([]);
      setCertificate(null);
      onRead(scan);
    } catch (error) {
      setProblem(problemText(error, "Actul nu a putut fi citit. Încearcă din nou sau completează manual."));
    } finally {
      lock.current = false;
      setBusy(null);
    }
  };

  if (!canReadIdPhotos) {
    return <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">Pentru a fotografia actul ai nevoie de versiunea nouă a aplicației. Până atunci completează datele de mână.</Text>;
  }

  const full = photos.length >= 2;
  const chosenType = form.choices.docTypes.find((type) => type.value === docType);
  const showCertificate = docType === "auto" || docType === "cei";
  const nothing = photos.length === 0 && !certificate;

  return (
    <View className="gap-[10px]">
      <Choices
        label="Tipul actului"
        value={docType}
        onChange={setDocType}
        options={[{ value: "auto" as const, label: "Detectare automată" }, ...form.choices.docTypes.flatMap((type) => (isDocType(type.value) ? [{ value: type.value, label: shortDoc(type.label) }] : []))]}
      />
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{chosenType?.hint ?? form.texts.scanHint}</Text>
      <View className="flex-row gap-[8px]">
        {canUseCamera ? (
          <Button variant="tinted" className="min-h-[48px] flex-1" disabled={full || busy !== null} style={full || busy !== null ? { opacity: 0.5 } : undefined} onPress={() => void openCamera("id")}>
            Fotografiază actul
          </Button>
        ) : null}
        <Button variant="tinted" className="min-h-[48px] flex-1" disabled={full || busy !== null} style={full || busy !== null ? { opacity: 0.5 } : undefined} onPress={() => void add("library", "id")}>
          Alege din galerie
        </Button>
      </View>
      {cameraNote?.state === "ask" ? (
        <View className="gap-[10px] rounded-[16px] bg-secondary p-[12px]">
          <Text className="font-ms text-[14px] leading-[20px] text-foreground">Habitoo folosește camera ca să fotografiezi actul de identitate. Fotografia nu se salvează nicăieri.</Text>
          <Button className="min-h-[48px]" onPress={() => void continueToCamera()}>
            Continuă
          </Button>
        </View>
      ) : null}
      {cameraNote?.state === "denied" ? (
        <View className="gap-[10px] rounded-[16px] bg-secondary p-[12px]">
          <Text className="font-ms text-[14px] leading-[20px] text-foreground">Camera este oprită pentru Habitoo. O poți porni din setările telefonului sau poți alege o poză din galerie.</Text>
          <Button variant="tinted" className="min-h-[48px]" onPress={() => void Linking.openSettings().catch(() => undefined)}>
            Deschide setările
          </Button>
        </View>
      ) : null}
      {photos.length > 0 || certificate ? (
        <View className="flex-row flex-wrap gap-[8px]">
          {photos.map((photo, i) => (
            <Thumb key={i} photo={photo} name={SIDES[i] ?? "Act"} disabled={busy !== null} onRemove={() => setPhotos((all) => all.filter((_, j) => j !== i))} />
          ))}
          {certificate ? <Thumb photo={certificate} name="Certificat" disabled={busy !== null} onRemove={() => setCertificate(null)} /> : null}
        </View>
      ) : null}
      {showCertificate && !certificate ? (
        <View className="gap-[6px]">
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">Pentru buletinul cu cip poți adăuga certificatul de atestare a domiciliului (opțional).</Text>
          <View className="flex-row gap-[8px]">
            {canUseCamera ? (
              <Button variant="ghost" className="min-h-[44px] flex-1" disabled={busy !== null} onPress={() => void openCamera("certificate")}>
                Fotografiază certificatul
              </Button>
            ) : null}
            <Button variant="ghost" className="min-h-[44px] flex-1" disabled={busy !== null} onPress={() => void add("library", "certificate")}>
              Certificat din galerie
            </Button>
          </View>
        </View>
      ) : null}
      {problem ? (
        <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[20px] text-destructive">
          {problem}
        </Text>
      ) : null}
      <Button className="min-h-[52px]" disabled={nothing || busy !== null} accessibilityState={{ disabled: nothing || busy !== null }} style={nothing || busy !== null ? { opacity: 0.5 } : undefined} onPress={() => void read()}>
        {busy === "read" ? "Se citește actul…" : busy === "photo" ? "Se pregătește fotografia…" : problem && !nothing ? "Încearcă din nou" : "Citește actul"}
      </Button>
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{form.texts.scanPrivacy}</Text>
    </View>
  );
}

const isDocType = (value: string): value is DocType => value === "ci" || value === "cei" || value === "pasaport" || value === "permis_sedere" || value === "altul";
/** „Carte de identitate (CI)” → „CI”, so the choices fit a phone. */
const shortDoc = (label: string) => /\(([^)]+)\)$/.exec(label)?.[1] ?? label;

function Thumb({ photo, name, onRemove, disabled }: { photo: IdPhoto; name: string; onRemove: () => void; disabled: boolean }) {
  const colors = useThemeColors();
  return (
    <View className="flex-row items-center gap-[8px] rounded-[14px] bg-secondary py-[4px] pl-[4px]">
      <Image source={{ uri: `data:${photo.contentType};base64,${photo.base64}` }} style={{ width: 44, height: 44, borderRadius: 10 }} contentFit="cover" cachePolicy="none" accessibilityLabel={`Fotografie: ${name}`} />
      <Text className="font-mb text-[13px] leading-[18px] text-foreground">{name}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`Elimină fotografia: ${name}`} disabled={disabled} onPress={onRemove} className="h-[44px] w-[44px] items-center justify-center active:opacity-60">
        <Icon name="x" size={16} color={colors.mutedForeground} weight={2.2} />
      </Pressable>
    </View>
  );
}

const PARTY_FIELDS: { field: PartyField; label: string; placeholder?: string; keyboard?: "number-pad" | "email-address" | "phone-pad"; capitalize?: "words" | "characters" }[] = [
  { field: "fullName", label: "Nume complet", capitalize: "words" },
  { field: "cnp", label: "CNP", keyboard: "number-pad" },
  { field: "citizenship", label: "Cetățenie" },
  { field: "idSeries", label: "Serie act", capitalize: "characters" },
  { field: "idNumber", label: "Număr act" },
  { field: "idIssuer", label: "Eliberat de" },
  { field: "idIssuedOn", label: "Data eliberării", placeholder: "ZZ.LL.AAAA" },
  { field: "birthDate", label: "Data nașterii", placeholder: "ZZ.LL.AAAA" },
  { field: "address", label: "Domiciliu" },
  { field: "email", label: "Email", keyboard: "email-address" },
  { field: "phone", label: "Telefon", keyboard: "phone-pad" },
];

/** One party of the contract: the contact it is linked to, the reading of the ID, and every field, typed or read. */
export function PartyCard({
  form,
  state,
  slot,
  onField,
  onPickContact,
  onUnlink,
  onRead,
  onConfirm,
  onSaveIdentity,
  drop,
  docType,
}: {
  form: ContractForm;
  state: NewContract;
  /** Either person of a side: the second one comes with its own words and the side's name plus „2”. */
  slot: { target: PartyKey; label: string; title: string };
  onField: (field: PartyField, value: string) => void;
  onPickContact: () => void;
  onUnlink: () => void;
  onRead: (scan: IdentityScan) => void;
  onConfirm: () => void;
  onSaveIdentity: (save: boolean) => void;
  /** Only on a second person: „Renunță la a doua persoană”. */
  drop?: { label: string; onPress: () => void };
  /** Only where the form asks for it (the buyer of a reservation): „Tip act”, one choice out of the CRM's list. */
  docType?: { label: string; value: string; options: readonly { value: string; label: string }[]; onChange: (value: string) => void };
}) {
  const [scanOpen, setScanOpen] = useState(false);
  const party = partyOf(state, form, slot.target);
  const info = partyInfo(state, slot.target);
  const pending = party.pending?.length ?? 0;
  return (
    <View className="gap-[12px] rounded-[20px] bg-card p-[14px]">
      <Text accessibilityRole="header" className="font-mx text-[18px] leading-[24px] text-foreground">
        {slot.title}
      </Text>
      <View className="flex-row flex-wrap gap-[8px]">
        <Button variant="tinted" className="min-h-[48px] flex-1" accessibilityLabel={`${slot.label}: alege din contacte`} onPress={onPickContact}>
          {info.contactName ? "Alt contact" : "Din contacte"}
        </Button>
        <Button variant="tinted" className="min-h-[48px] flex-1" accessibilityState={{ expanded: scanOpen }} aria-expanded={scanOpen} accessibilityLabel={`${slot.label}: citește actul de identitate`} onPress={() => setScanOpen((open) => !open)}>
          {scanOpen ? "Închide citirea" : "Citește actul"}
        </Button>
      </View>
      {info.contactName ? (
        <View className="flex-row items-center justify-between gap-[8px]">
          <Text className="min-w-0 flex-1 font-ms text-[14px] leading-[20px] text-foreground">Legat de contactul {info.contactName}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`Scoate legătura cu ${info.contactName}`} onPress={onUnlink} className="min-h-[44px] justify-center px-[4px] active:opacity-70">
            <Text className="font-mb text-[14px] leading-[20px] text-brass-text">Scoate</Text>
          </Pressable>
        </View>
      ) : null}
      {info.storedNote ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{info.storedNote}</Text> : null}
      {scanOpen ? (
        <IdScan
          form={form}
          contactId={party.contactId && info.canSaveIdentity ? party.contactId : undefined}
          onRead={(scan) => {
            setScanOpen(false);
            onRead(scan);
          }}
        />
      ) : null}
      {info.warnings.map((warning) => (
        <Text key={warning} accessibilityRole="alert" className="font-ms text-[14px] leading-[20px] text-brass-text">
          {warning}
        </Text>
      ))}
      {party.needsAddress && !party.address.trim() && info.needsAddressNote ? (
        <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[20px] text-destructive">
          {info.needsAddressNote}
        </Text>
      ) : null}
      {pending > 0 ? (
        <View accessibilityRole="alert" className="gap-[10px] rounded-[16px] bg-secondary p-[12px]">
          <Text className="font-ms text-[14px] leading-[20px] text-foreground">Unele câmpuri sunt marcate „de verificat”. Compară-le cu actul, corectează ce e greșit, apoi confirmă.</Text>
          <Button className="min-h-[48px]" accessibilityLabel={`${slot.label}: am verificat datele`} onPress={onConfirm}>
            Am verificat datele
          </Button>
        </View>
      ) : null}
      {docType ? (
        <Field label={docType.label}>
          <Choices label={`${slot.label}: ${docType.label.toLowerCase()}`} value={docType.value} onChange={docType.onChange} options={docType.options.map((option) => ({ value: option.value, label: option.label }))} />
        </Field>
      ) : null}
      {PARTY_FIELDS.map(({ field, label, placeholder, keyboard, capitalize }) => (
        <TextField
          key={field}
          label={label}
          value={party[field]}
          onChange={(value) => onField(field, value)}
          placeholder={placeholder}
          keyboard={keyboard}
          capitalize={capitalize}
          badge={fieldBadge(state, form, slot.target, field)}
          reasons={info.reasons[field]}
        />
      ))}
      {party.contactId && party.scanned && info.canSaveIdentity ? (
        <View className="flex-row items-center gap-[4px]">
          <Tick checked={party.saveIdentity === true} label="Salvează datele și pe fișa clientului" onChange={onSaveIdentity} />
          <Text className="min-w-0 flex-1 font-ms text-[14px] leading-[20px] text-foreground">Salvează datele și pe fișa clientului</Text>
        </View>
      ) : null}
      {drop ? (
        <Pressable accessibilityRole="button" onPress={drop.onPress} className="min-h-[48px] items-center justify-center rounded-control px-[12px] active:bg-secondary">
          <Text className="text-center font-mb text-[15px] leading-[21px] text-destructive">{drop.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** The inventory of a rental: add, change, remove. No location; „Nou” is the first state. */
export function InventoryEditor({ items, conditions, onChange, disabled }: { items: readonly InventoryItem[]; conditions: readonly string[]; onChange: (items: InventoryItem[]) => void; disabled?: boolean }) {
  const colors = useThemeColors();
  const set = (index: number, patch: Partial<InventoryItem>) => onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  return (
    <View className="gap-[10px]">
      <Text className="font-ms text-[13px] leading-[18px] text-muted-foreground">{inventoryCount(namedItems(items).length)}</Text>
      {items.map((item, index) => (
        <View key={index} className="gap-[10px] rounded-[18px] bg-card p-[14px]">
          <View className="flex-row items-center justify-between gap-[8px]">
            <Text accessibilityRole="header" className="font-mb text-[15px] leading-[21px] text-foreground">
              Articolul {index + 1}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Șterge articolul ${index + 1}${item.name.trim() ? `, ${item.name.trim()}` : ""}`}
              disabled={disabled}
              onPress={() => onChange(items.filter((_, i) => i !== index))}
              className="h-[44px] w-[44px] items-center justify-center active:opacity-60"
            >
              <Icon name="x" size={18} color={colors.destructive} weight={2.2} />
            </Pressable>
          </View>
          <TextField label="Denumire" value={item.name} onChange={(name) => set(index, { name })} placeholder="De exemplu: Frigider" disabled={disabled} />
          <TextField label="Cantitate" value={String(item.quantity)} onChange={(value) => set(index, { quantity: Math.min(999, Math.max(1, Number(digits(value)) || 1)) })} keyboard="number-pad" disabled={disabled} />
          <Field label="Stare">
            <Choices label={`Starea articolului ${index + 1}`} value={item.condition} onChange={(condition) => set(index, { condition })} options={conditions.map((value) => ({ value, label: value }))} />
          </Field>
          <TextField label="Observații" value={item.notes} onChange={(notes) => set(index, { notes })} placeholder="Opțional" disabled={disabled} />
        </View>
      ))}
      <Button variant="tinted" className="min-h-[52px]" disabled={disabled || items.length >= 100} onPress={() => onChange([...items, newInventoryItem(conditions)])}>
        Adaugă un articol
      </Button>
    </View>
  );
}
