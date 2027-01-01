import * as Crypto from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, type ScrollViewInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices, Fact, Field } from "@/components/app/Choices";
import { ChoiceRows, InventoryEditor, Notice, PartyCard, Picker, PickRow, StepHeader, TextField } from "@/components/app/ContractNewParts";
import { Tick } from "@/components/app/ContractParts";
import { Icon } from "@/components/app/Icon";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { SkeletonBlock } from "@/components/app/Skeleton";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import {
  addSecond,
  applyContact,
  applyProperty,
  applyScan,
  chooseKind,
  confirmScan,
  type ContractForm,
  type ContractKind,
  contractSteps,
  createFailure,
  createLabel,
  decimal,
  digits,
  DROP_SECOND_CONFIRM,
  DROP_SECOND_KEEP,
  DROP_SECOND_NOTE,
  DROP_SECOND_QUESTION,
  dropSecond,
  type DraftCheck,
  hasSecond,
  kindInfo,
  languageChoices,
  languageName,
  type NewContract,
  type PartyKey,
  type PartyTarget,
  requestFor,
  reviewRows,
  secondFilled,
  secondKey,
  setPartyField,
  setSaveIdentity,
  startContract,
  STEP_TITLES,
  toggleViewing,
  unlinkContact,
} from "@/lib/contract-new";
import { success } from "@/lib/haptics";
import { RESERVATION_KNOWS, RESERVATION_LABEL } from "@/lib/reservation-new";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { contractLoadProblem, problemText, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

type Open = { what: "property" } | { what: "viewing" } | { what: "language" } | { what: "contact"; target: PartyKey; linkable: boolean } | null;
type Classic = NewContract["draft"]["classic"];
type C5 = NewContract["draft"]["c5"];

/**
 * „Contract nou”: the type, the property, the parties, the terms, the inventory of a rental, the second language and a
 * final check, one short step at a time. What is typed stays in this screen's memory while the agent moves back and
 * forth, and is gone when the screen closes: nothing from an ID is written to the phone.
 */
export default function NewContractScreen() {
  const from = useLocalSearchParams<{ propertyId?: string; contactId?: string; leadId?: string }>();
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { fetchContractForm, checkContractDraft } = store;
  const [form, setForm] = useState<ContractForm | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [state, setState] = useState<NewContract | null>(null);
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState<Open>(null);
  const [check, setCheck] = useState<DraftCheck | null>(null);
  const [checkProblem, setCheckProblem] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  /** The side whose second person the agent is about to give up, while the question is on screen. */
  const [dropping, setDropping] = useState<PartyTarget | null>(null);
  const lock = useRef(false);
  const request = useRef<{ payload: string; id: string } | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);

  const load = useCallback(() => {
    setProblem(null);
    setForm(null);
    fetchContractForm({ ...(from.propertyId ? { propertyId: from.propertyId } : {}), ...(from.contactId ? { contactId: from.contactId } : {}), ...(from.leadId ? { leadId: from.leadId } : {}) })
      .then((loaded) => {
        setForm(loaded);
        setState((current) => current ?? startContract(loaded));
      })
      .catch((error: unknown) => setProblem(contractLoadProblem(error, "contract")));
  }, [fetchContractForm, from.propertyId, from.contactId, from.leadId]);
  useEffect(load, [load]);

  const info = form && state ? kindInfo(form, state.draft.kind) : null;
  const steps = info ? contractSteps(info) : [];
  const step = steps[Math.min(index, steps.length - 1)];
  const draft = state?.draft;

  const go = useCallback((to: number) => {
    setOpen(null);
    setFailure(null);
    setDropping(null);
    setIndex(to);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, []);

  /** One step back: out of a list, then to the step before, then out of the form. */
  const back = useCallback(() => {
    if (creating) return true;
    if (open) setOpen(null);
    else if (index > 0) go(index - 1);
    else if (router.canGoBack()) router.back();
    else router.replace("/contracts");
    return true;
  }, [creating, open, index, go]);
  useEffect(() => {
    const handler = BackHandler.addEventListener("hardwareBackPress", back);
    return () => handler.remove();
  }, [back]);

  // The final check runs each time the agent reaches the last step, with the CRM's own rules.
  const runCheck = useCallback(() => {
    if (!draft) return;
    setCheck(null);
    setCheckProblem(null);
    checkContractDraft(draft)
      .then(setCheck)
      .catch((error: unknown) => setCheckProblem(problemText(error, "Verificarea nu a putut fi făcută. Încearcă din nou.")));
  }, [checkContractDraft, draft]);
  const reviewing = step === "review";
  useEffect(() => {
    if (reviewing) runCheck();
    // Asked once per arrival on the step; the form cannot change while it is shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewing]);

  if (problem) {
    return (
      <View className="flex-1 bg-background">
        <Bar title="Contract nou" onBack={back} top={insets.top} />
        <OwnerProblemView problem={problem} onRetry={load} />
      </View>
    );
  }
  if (!form || !state || !info || !step || !draft) {
    return (
      <View className="flex-1 bg-background">
        <Bar title="Contract nou" onBack={back} top={insets.top} />
        <View accessibilityLabel="Se încarcă formularul" className="gap-[14px] px-[20px] pt-[12px]">
          <SkeletonBlock className="h-[4px] rounded-full" />
          <SkeletonBlock className="h-[28px] w-3/5 rounded-full" />
          <SkeletonBlock className="h-[280px] rounded-[20px]" />
        </View>
      </View>
    );
  }

  const change = (next: (current: NewContract) => NewContract) => setState((current) => (current ? next(current) : current));
  const classic = (patch: Partial<Classic>) => change((s) => ({ ...s, draft: { ...s.draft, classic: { ...s.draft.classic, ...patch } } }));
  const c5 = (patch: Partial<C5>) => change((s) => ({ ...s, draft: { ...s.draft, c5: { ...s.draft.c5, ...patch } } }));
  const bilingual = Boolean(draft.secondLanguage);

  const pickProperty = (id: string) => {
    if (picking) return;
    setPicking(true);
    store
      .fetchContractProperty(id)
      .then((prefill) => {
        change((s) => applyProperty(s, form, prefill));
        setOpen(null);
      })
      .catch((error: unknown) => toast.error(problemText(error, "Proprietatea nu a putut fi citită. Încearcă din nou.")))
      .finally(() => setPicking(false));
  };
  const pickContact = (id: string, target: PartyKey, linkable: boolean) => {
    if (picking) return;
    setPicking(true);
    store
      .fetchContractContact(id)
      .then((contact) => {
        change((s) => applyContact(s, form, target, contact, linkable));
        setOpen(null);
      })
      .catch((error: unknown) => toast.error(problemText(error, "Contactul nu a putut fi citit. Încearcă din nou.")))
      .finally(() => setPicking(false));
  };

  const create = () => {
    // A second tap while the first request is on its way starts nothing.
    if (lock.current) return;
    lock.current = true;
    setCreating(true);
    setFailure(null);
    request.current = requestFor(request.current, draft, () => Crypto.randomUUID());
    store
      .createContract({ ...draft, requestId: request.current.id })
      .then((created) => {
        success();
        toast.show({ message: created.warning ?? "Contract creat." });
        router.replace({ pathname: "/contracts/[id]", params: { id: created.id } });
      })
      .catch((error: unknown) => {
        setFailure(createFailure(problemText(error, "Verifică internetul și încearcă din nou.")));
        // What stops it may have changed: the check is asked again.
        runCheck();
      })
      .finally(() => {
        lock.current = false;
        setCreating(false);
      });
  };

  const last = index >= steps.length - 1;
  const blocked = last && (check === null || check.problems.length > 0);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <Bar title="Contract nou" onBack={back} top={insets.top} />
      {open ? (
        <View style={[readable, { flex: 1, paddingHorizontal: 20, paddingTop: 8, paddingBottom: insets.bottom }]}>
          {open.what === "property" ? (
            <Picker
              title="Alege proprietatea"
              placeholder="Caută după titlu sau referință"
              load={store.findContractProperties}
              onPick={(row) => pickProperty(row.id)}
              onClose={() => setOpen(null)}
              none={{
                label: "Fără proprietate",
                onPress: () => {
                  change((s) => applyProperty(s, form, null));
                  setOpen(null);
                },
              }}
              emptyText="Nicio proprietate găsită."
            />
          ) : open.what === "viewing" ? (
            <Picker
              title={`Imobile vizionate (${state.viewing.length} alese)`}
              placeholder="Caută după titlu sau referință"
              load={store.findContractProperties}
              isOn={(row) => state.viewing.some((p) => p.id === row.id)}
              onPick={(row) => change((s) => toggleViewing(s, { id: row.id, label: row.label }))}
              onClose={() => setOpen(null)}
              doneLabel="Gata"
              emptyText="Nicio proprietate găsită."
            />
          ) : open.what === "language" ? (
            <Picker
              title="A doua limbă"
              placeholder="Caută limba"
              load={async (q) => languageChoices(form, q).map((language) => ({ id: language.code, label: language.name, detail: language.nativeName }))}
              onPick={(row) => {
                change((s) => ({ ...s, draft: { ...s.draft, secondLanguage: row.id } }));
                setOpen(null);
              }}
              onClose={() => setOpen(null)}
              none={{
                label: form.noLanguageLabel,
                onPress: () => {
                  change((s) => {
                    const { secondLanguage: _gone, ...rest } = s.draft;
                    return { ...s, draft: rest };
                  });
                  setOpen(null);
                },
              }}
              emptyText="Nicio limbă găsită."
            />
          ) : (
            <Picker
              title="Alege contactul"
              placeholder="Caută după nume sau telefon"
              load={async (q) => (await store.findContacts(q)).map((contact) => ({ id: contact.id, label: contact.name, detail: [contact.phone, contact.email].filter(Boolean).join(" · ") || null }))}
              onPick={(row) => pickContact(row.id, open.target, open.linkable)}
              onClose={() => setOpen(null)}
              emptyText="Niciun contact găsit."
            />
          )}
        </View>
      ) : (
        <>
          <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24, gap: 16 }]}>
            <StepHeader steps={steps} index={index} />

            {step === "kind" ? (
              <>
                <ChoiceRows<ContractKind | typeof RESERVATION_KNOWS>
                  label="Tipul contractului"
                  value={draft.kind}
                  onChange={(kind) => {
                    // The reservation has its own form, with the CRM's own steps.
                    if (kind === RESERVATION_KNOWS) router.replace({ pathname: "/contracts/new-reservation", params: { ...(from.propertyId ? { propertyId: from.propertyId } : {}), ...(from.contactId ? { contactId: from.contactId } : {}), ...(from.leadId ? { leadId: from.leadId } : {}) } });
                    else change((s) => chooseKind(s, form, kind));
                  }}
                  // RZ5: shown only when the CRM says this agent may create it; the CRM refuses the form and the creation anyway.
                  options={[...form.kinds.map((k) => ({ value: k.kind, label: k.label })), ...(form.reservation === true ? [{ value: RESERVATION_KNOWS as typeof RESERVATION_KNOWS, label: RESERVATION_LABEL }] : [])]}
                />
                {info.note ? <Notice tone="warn">{info.note}</Notice> : null}
                {info.templates.length === 0 ? (
                  <Notice tone="bad">Șablonul documentului nu este disponibil.</Notice>
                ) : info.templates.length > 1 ? (
                  <View className="gap-[8px]">
                    <Label>Șablon</Label>
                    <ChoiceRows label="Șablon" value={draft.templateId} onChange={(templateId) => change((s) => ({ ...s, draft: { ...s.draft, templateId } }))} options={info.templates.map((t) => ({ value: t.id, label: t.name }))} />
                  </View>
                ) : (
                  <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">Șablon: {info.templates[0]!.name}</Text>
                )}
              </>
            ) : null}

            {step === "property" ? (
              <>
                <PickRow label="Proprietate" value={state.propertyLabel ?? "Fără proprietate"} onPress={() => setOpen({ what: "property" })} />
                {draft.kind === "rent_agreement" && !draft.propertyId ? (
                  <View className="gap-[12px] rounded-[20px] bg-card p-[14px]">
                    <TextField label="Adresa imobilului" value={draft.classic.manualPropertyAddress} onChange={(manualPropertyAddress) => classic({ manualPropertyAddress })} placeholder="Str. …, nr. …, bl. …, ap. …, localitate, județ" />
                    <TextField label="Număr camere" value={draft.classic.manualRooms} onChange={(manualRooms) => classic({ manualRooms })} keyboard="number-pad" />
                  </View>
                ) : null}
                {draft.kind === "exclusive_representation" ? (
                  <View className="gap-[12px] rounded-[20px] bg-card p-[14px]">
                    <Label>Date proprietate (editabile)</Label>
                    {form.choices.exclusiveProperty.map((field) => {
                      const key = field.value as keyof Classic["exclusiveProperty"];
                      if (!(key in draft.classic.exclusiveProperty)) return null;
                      return <TextField key={key} label={field.label} value={draft.classic.exclusiveProperty[key]} onChange={(value) => classic({ exclusiveProperty: { ...draft.classic.exclusiveProperty, [key]: value } })} />;
                    })}
                  </View>
                ) : null}
                {draft.kind === "loan_for_use" ? (
                  <View className="gap-[12px] rounded-[20px] bg-card p-[14px]">
                    <TextField label="Adresa proprietății" value={draft.c5.propertyAddress} onChange={(propertyAddress) => c5({ propertyAddress })} />
                    <TextField label="Nr. carte funciară" value={draft.c5.landBook} onChange={(landBook) => c5({ landBook })} />
                    <TextField label="Nr. cadastral" value={draft.c5.cadastralNumber} onChange={(cadastralNumber) => c5({ cadastralNumber })} />
                  </View>
                ) : null}
                {draft.kind === "viewing" ? (
                  <View className="gap-[8px]">
                    <PickRow label="Imobile vizionate (minim 1)" value={state.viewing.length === 0 ? "Niciunul ales" : state.viewing.length === 1 ? "Un imobil ales" : `${state.viewing.length} imobile alese`} onPress={() => setOpen({ what: "viewing" })} />
                    {state.viewing.map((property) => (
                      <View key={property.id} className="min-h-[48px] flex-row items-center gap-[8px] rounded-[16px] bg-card pl-[16px]">
                        <Text className="min-w-0 flex-1 font-ms text-[15px] leading-[21px] text-foreground">{property.label}</Text>
                        <Pressable accessibilityRole="button" accessibilityLabel={`Scoate ${property.label}`} onPress={() => change((s) => toggleViewing(s, property))} className="h-[48px] w-[48px] items-center justify-center active:opacity-60">
                          <Icon name="x" size={16} color={colors.mutedForeground} weight={2.2} />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                ) : null}
              </>
            ) : null}

            {step === "parties"
              ? info.slots.map((slot) => {
                  const card = (key: PartyKey, words: { label: string; title: string; linkable: boolean }, drop?: { label: string; onPress: () => void }) => (
                    <PartyCard
                      key={key}
                      form={form}
                      state={state}
                      slot={{ target: key, label: words.label, title: words.title }}
                      onField={(field, value) => change((s) => setPartyField(s, form, key, field, value))}
                      onPickContact={() => setOpen({ what: "contact", target: key, linkable: words.linkable })}
                      onUnlink={() => change((s) => unlinkContact(s, form, key))}
                      onRead={(scan) => {
                        change((s) => applyScan(s, form, key, scan));
                        toast.show({ message: scan.pending.length ? "Datele au fost completate. Verifică câmpurile marcate." : "Datele din act au fost completate." });
                      }}
                      onConfirm={() => change((s) => confirmScan(s, form, key))}
                      onSaveIdentity={(saveIdentity) => change((s) => setSaveIdentity(s, form, key, saveIdentity))}
                      {...(drop ? { drop } : {})}
                    />
                  );
                  const second = slot.second;
                  return (
                    <View key={slot.target} className="gap-[10px]">
                      {card(slot.target, slot)}
                      {!second ? null : !hasSecond(state, slot.target) ? (
                        <Button variant="tinted" className="min-h-[52px]" onPress={() => change((s) => addSecond(s, form, slot.target))}>
                          {second.add}
                        </Button>
                      ) : (
                        <>
                          {card(secondKey(slot.target), second, {
                            label: second.drop,
                            // Nothing typed yet: it simply goes. Otherwise the agent is asked first.
                            onPress: () => (secondFilled(state, form, slot.target) ? setDropping(slot.target) : change((s) => dropSecond(s, slot.target))),
                          })}
                          {dropping === slot.target ? (
                            <View accessibilityRole="alert" className="gap-[10px] rounded-[20px] bg-card p-[16px]">
                              <Text className="font-mx text-[18px] leading-[24px] text-foreground">{DROP_SECOND_QUESTION}</Text>
                              <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{DROP_SECOND_NOTE}</Text>
                              <View className="flex-row gap-[8px]">
                                <Button variant="tinted" className="min-h-[52px] flex-1" onPress={() => setDropping(null)}>
                                  {DROP_SECOND_KEEP}
                                </Button>
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={`${DROP_SECOND_CONFIRM}: ${second.label.toLowerCase()}`}
                                  onPress={() => {
                                    setDropping(null);
                                    change((s) => dropSecond(s, slot.target));
                                  }}
                                  className="min-h-[52px] flex-1 items-center justify-center rounded-control bg-destructive px-[12px] py-[8px] active:opacity-80"
                                >
                                  <Text className="text-center font-mb text-destructive-foreground">{DROP_SECOND_CONFIRM}</Text>
                                </Pressable>
                              </View>
                            </View>
                          ) : null}
                        </>
                      )}
                    </View>
                  );
                })
              : null}

            {step === "terms" ? (
              <View className="gap-[12px] rounded-[20px] bg-card p-[14px]">
                {draft.kind === "rent_agreement" ? (
                  <>
                    <TextField label="Destinație" value={draft.classic.destination} onChange={(destination) => classic({ destination })} />
                    <TextField label="Durată (luni)" value={draft.classic.durationMonths} onChange={(value) => classic({ durationMonths: digits(value) })} keyboard="number-pad" />
                    <TextField label="Data începerii" value={draft.classic.startDate} onChange={(startDate) => classic({ startDate })} placeholder="ZZ.LL.AAAA" />
                    <TextField label="Chirie lunară" value={draft.classic.rent} onChange={(value) => classic({ rent: decimal(value) })} keyboard="decimal-pad" />
                    <TextField label="Monedă" value={draft.classic.currency} onChange={(currency) => classic({ currency })} capitalize="characters" />
                    <TextField label="Garanție" value={draft.classic.deposit} onChange={(value) => classic({ deposit: decimal(value) })} keyboard="decimal-pad" />
                  </>
                ) : draft.kind === "exclusive_representation" ? (
                  <>
                    <TextField label="Comision (%)" value={draft.classic.commission} onChange={(commission) => classic({ commission })} />
                    <TextField label="Durată (luni)" value={draft.classic.durationMonths || "6"} onChange={(value) => classic({ durationMonths: digits(value) })} keyboard="number-pad" />
                    <Field label="Negociabil">
                      <Choices label="Negociabil" value={draft.classic.negotiable} onChange={(negotiable) => classic({ negotiable })} options={[{ value: "DA" as const, label: "DA" }, { value: "NU" as const, label: "NU" }]} />
                    </Field>
                  </>
                ) : (
                  <>
                    {draft.kind === "commission" ? (
                      <>
                        <Field label="Calitatea clientului">
                          <Choices label="Calitatea clientului" value={draft.c5.clientCapacity} onChange={(clientCapacity) => c5({ clientCapacity })} options={form.choices.clientCapacities.map((value) => ({ value, label: value }))} />
                        </Field>
                        <Field label="Tipul tranzacției">
                          <Choices label="Tipul tranzacției" value={draft.c5.transactionType} onChange={(transactionType) => c5({ transactionType })} options={form.choices.transactionTypes.map((value) => ({ value, label: value }))} />
                        </Field>
                        <TextField label="Comision" value={draft.c5.commission} onChange={(commission) => c5({ commission })} placeholder="3% + TVA din prețul de vânzare" />
                        <TextField label="Durată (luni)" value={draft.c5.durationMonths} onChange={(value) => c5({ durationMonths: digits(value) })} keyboard="number-pad" />
                        <Field label="Momentul plății comisionului">
                          <Choices label="Momentul plății comisionului" value={draft.c5.paymentMoment} onChange={(paymentMoment) => c5({ paymentMoment })} options={form.choices.paymentMoments.map((value) => ({ value, label: `la ${value}` }))} />
                        </Field>
                        <TextField label="Luni de protecție" value={draft.c5.protectionMonths} onChange={(value) => c5({ protectionMonths: digits(value) })} keyboard="number-pad" />
                      </>
                    ) : draft.kind === "loan_for_use" ? (
                      <>
                        <Field label="Scopul folosinței">
                          <Choices label="Scopul folosinței" value={draft.c5.usePurpose} onChange={(usePurpose) => c5({ usePurpose })} options={form.choices.usePurposes.map((value) => ({ value, label: value }))} />
                        </Field>
                        <TextField label="Data începerii" value={draft.c5.startDate} onChange={(startDate) => c5({ startDate })} placeholder="ZZ.LL.AAAA" />
                        <TextField label="Durata (luni)" value={draft.c5.loanMonths} onChange={(value) => c5({ loanMonths: digits(value) })} keyboard="number-pad" disabled={draft.c5.loanIndefinite} />
                        <View className="flex-row items-center gap-[4px]">
                          <Tick checked={draft.c5.loanIndefinite} label="Durată nedeterminată" onChange={(loanIndefinite) => c5({ loanIndefinite })} />
                          <Text className="min-w-0 flex-1 font-ms text-[15px] leading-[21px] text-foreground">Durată nedeterminată</Text>
                        </View>
                      </>
                    ) : (
                      <>
                        <TextField label="Data vizionării" value={draft.c5.viewingDate} onChange={(viewingDate) => c5({ viewingDate })} placeholder="ZZ.LL.AAAA" />
                        <Field label="Tipul tranzacției">
                          <Choices label="Tipul tranzacției" value={draft.c5.transactionType} onChange={(transactionType) => c5({ transactionType })} options={form.choices.transactionTypes.map((value) => ({ value, label: value }))} />
                        </Field>
                        <TextField label="Comision" value={draft.c5.commission} onChange={(commission) => c5({ commission })} placeholder="2% + TVA din prețul de vânzare" />
                        <TextField label="Luni de protecție" value={draft.c5.protectionMonths} onChange={(value) => c5({ protectionMonths: digits(value) })} keyboard="number-pad" />
                      </>
                    )}
                    <TextField label="Localitatea încheierii" value={draft.c5.locality} onChange={(locality) => c5({ locality })} />
                    <TextField label="Număr de exemplare" value={draft.c5.copies} onChange={(value) => c5({ copies: digits(value) })} keyboard="number-pad" />
                  </>
                )}
              </View>
            ) : null}

            {step === "inventory" ? (
              <>
                <View className="flex-row items-start gap-[4px] rounded-[20px] bg-card py-[10px] pl-[6px] pr-[14px]">
                  <Tick checked={draft.classic.includeInventory} label="Include proces-verbal de predare-primire" onChange={(includeInventory) => classic({ includeInventory })} />
                  <View className="min-w-0 flex-1 pt-[10px]">
                    <Text className="font-mb text-[16px] leading-[22px] text-foreground">Include proces-verbal de predare-primire</Text>
                    <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{form.texts.inventoryNote}</Text>
                  </View>
                </View>
                {draft.classic.includeInventory ? <InventoryEditor items={draft.classic.inventory} conditions={form.choices.inventoryConditions} onChange={(inventory) => classic({ inventory })} /> : null}
              </>
            ) : null}

            {step === "language" ? (
              <>
                <PickRow label="A doua limbă" value={languageName(form, draft.secondLanguage)} onPress={() => setOpen({ what: "language" })} />
                <Notice>
                  {bilingual
                    ? `Contractul va fi în română și în ${(form.languages.find((l) => l.code === draft.secondLanguage)?.name ?? "").toLowerCase()}. ${form.texts.translationWait} Înainte de trimiterea la semnat, verifici traducerea în fișa contractului.`
                    : "Opțional. Fără a doua limbă, contractul este doar în română."}
                </Notice>
              </>
            ) : null}

            {step === "review" ? (
              <>
                <View className="overflow-hidden rounded-[20px] bg-card">
                  {reviewRows(state, form).map((row, i) => (
                    <Fact key={`${row.label}-${i}`} label={row.label} value={row.value} first={i === 0} />
                  ))}
                </View>
                {checkProblem ? (
                  <>
                    <Notice tone="bad">{checkProblem}</Notice>
                    <Button variant="tinted" className="min-h-[48px]" onPress={runCheck}>
                      Verifică din nou
                    </Button>
                  </>
                ) : check === null ? (
                  <View accessibilityLabel="Se verifică datele" className="gap-[8px]">
                    <SkeletonBlock className="h-[48px] rounded-[16px]" />
                  </View>
                ) : check.problems.length > 0 ? (
                  <View accessibilityRole="alert" className="gap-[8px] rounded-[16px] bg-card p-[14px]">
                    <Text className="font-mb text-[15px] leading-[21px] text-foreground">Mai este de completat</Text>
                    {check.problems.map((sentence) => (
                      <Text key={sentence} className="font-ms text-[14px] leading-[20px] text-destructive">
                        {sentence}
                      </Text>
                    ))}
                  </View>
                ) : (
                  <Notice>Datele sunt complete. Contractul se creează ca ciornă și îl poți citi înainte de a-l trimite la semnat.</Notice>
                )}
                {info.note ? <Notice tone="warn">{info.note}</Notice> : null}
                {check?.notes.map((note) => <Notice key={note}>{note}</Notice>)}
                {creating && bilingual ? <Notice>Se traduce tot textul contractului. Poate dura până la un minut și jumătate; ține aplicația deschisă.</Notice> : null}
                {failure ? <Notice tone="bad">{failure}</Notice> : null}
              </>
            ) : null}
          </ScrollView>
          <View className="flex-row gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 10 }}>
            <ToastLift />
            {index > 0 ? (
              <Button variant="tinted" className="min-h-[52px] flex-1" disabled={creating} onPress={() => go(index - 1)}>
                Înapoi
              </Button>
            ) : null}
            {last ? (
              <Button className="min-h-[52px] flex-[2]" disabled={blocked || creating} accessibilityState={{ disabled: blocked || creating, busy: creating }} style={blocked || creating ? { opacity: 0.5 } : undefined} onPress={create}>
                {createLabel(creating, bilingual)}
              </Button>
            ) : (
              <Button className="min-h-[52px] flex-[2]" accessibilityLabel={`Continuă la pasul următor: ${STEP_TITLES[steps[index + 1]!]}`} onPress={() => go(index + 1)}>
                Continuă
              </Button>
            )}
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}

function Label({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="font-mb text-[13px] leading-[18px] text-muted-foreground">
      {children}
    </Text>
  );
}

/** The top row: back goes one step back before it leaves the form. */
function Bar({ title, onBack, top }: { title: string; onBack: () => void; top: number }) {
  const colors = useThemeColors();
  return (
    <View className="flex-row items-center gap-[4px] bg-background pl-[10px] pr-[20px]" style={{ paddingTop: top + 10 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Înapoi" onPress={onBack} className="h-[44px] w-[44px] items-center justify-center rounded-full active:opacity-60">
        <Icon name="left" size={22} color={colors.foreground} weight={2.2} />
      </Pressable>
      <Text accessibilityRole="header" className="flex-1 font-mx tracking-[-0.55px] text-[22px] leading-[28px] text-foreground" numberOfLines={1}>
        {title}
      </Text>
    </View>
  );
}
