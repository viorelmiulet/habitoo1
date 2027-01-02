import * as Crypto from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, type ScrollViewInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Fact, Field } from "@/components/app/Choices";
import { ChoiceRows, Notice, PartyCard, Picker, PickRow, TextField } from "@/components/app/ContractNewParts";
import { Icon } from "@/components/app/Icon";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { SkeletonBlock } from "@/components/app/Skeleton";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { ToastLift, useToast } from "@/components/ui/Toast";
import {
  addSecond,
  applyContact,
  applyScan,
  confirmScan,
  type ContractForm,
  createFailure,
  createLabel,
  DROP_SECOND_CONFIRM,
  DROP_SECOND_KEEP,
  DROP_SECOND_NOTE,
  DROP_SECOND_QUESTION,
  dropSecond,
  hasSecond,
  languageChoices,
  languageName,
  type NewContract,
  type PartyKey,
  secondFilled,
  setPartyField,
  setSaveIdentity,
  unlinkContact,
} from "@/lib/contract-new";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import {
  BUYER,
  BUYER2,
  CHECK_ON,
  chooseDocType,
  dateMask,
  dateShown,
  dateTyped,
  docTypeShown,
  fieldNotices,
  fieldProblem,
  fieldShown,
  forgetDocType,
  isChecked,
  noticeTone,
  RESERVATION_LABEL,
  type ReservationAnswer,
  reservationDraft,
  type ReservationFieldInfo,
  type ReservationInfo,
  type ReservationNew,
  type ReservationNotice,
  reservationRequest,
  reservationReview,
  reservationStepLabel,
  reservationStepTitles,
  secondBuyerAllowed,
  setValue,
  startReservation,
  stepOfField,
  valueOf,
  withoutProperty,
  withProperty,
} from "@/lib/reservation-new";
import { contractLoadProblem, problemText, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

type Open = { what: "property" } | { what: "language" } | { what: "preview" } | { what: "contact"; target: PartyKey; linkable: boolean } | null;

/**
 * „Contract de rezervare”: the sections of the site's form, one short step at a time. The steps, the choices, what a
 * choice opens, every message, the equivalent in lei and the text of the contract come from the CRM; this screen only
 * shows them and keeps what was typed while it is open. Nothing from an ID and no bank account stays on the phone.
 */
export default function NewReservationScreen() {
  const from = useLocalSearchParams<{ propertyId?: string; contactId?: string; leadId?: string }>();
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { fetchReservationForm, fetchContractForm, checkReservation } = store;
  const [info, setInfo] = useState<ReservationInfo | null>(null);
  const [form, setForm] = useState<ContractForm | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [state, setState] = useState<ReservationNew | null>(null);
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState<Open>(null);
  const [answer, setAnswer] = useState<ReservationAnswer | null>(null);
  /** The form the last answer was given for; a newer form waits for its own answer before it can be created. */
  const [answeredFor, setAnsweredFor] = useState<string | null>(null);
  const [checkProblem, setCheckProblem] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [attempted, setAttempted] = useState(false);
  const [creating, setCreating] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [dropping, setDropping] = useState(false);
  const lock = useRef(false);
  const request = useRef<{ payload: string; id: string } | null>(null);
  const turn = useRef(0);
  const scroll = useRef<ScrollViewInstance>(null);

  const load = useCallback(() => {
    setProblem(null);
    setInfo(null);
    setForm(null);
    const ask = { ...(from.propertyId ? { propertyId: from.propertyId } : {}), ...(from.leadId ? { leadId: from.leadId } : {}) };
    Promise.all([fetchReservationForm(ask), fetchContractForm({ ...ask, ...(from.contactId ? { contactId: from.contactId } : {}) })])
      .then(([loadedInfo, loadedForm]) => {
        setInfo(loadedInfo);
        setForm(loadedForm);
        setState((current) => current ?? startReservation(loadedInfo, loadedForm));
      })
      .catch((error: unknown) => setProblem(contractLoadProblem(error, "contract")));
  }, [fetchReservationForm, fetchContractForm, from.propertyId, from.contactId, from.leadId]);
  useEffect(load, [load]);

  const titles = info ? reservationStepTitles(info) : [];
  const last = titles.length > 0 && index >= titles.length - 1;
  const draft = state && form ? reservationDraft(state, form) : null;
  const draftKey = draft ? JSON.stringify(draft) : "";

  // Each change is sent to the CRM, which answers with the text, the messages and what still stops the contract.
  useEffect(() => {
    if (!draft || !draft.templateId) return;
    const mine = ++turn.current;
    const timer = setTimeout(() => {
      checkReservation(draft)
        .then((result) => {
          if (mine !== turn.current) return;
          setAnswer(result);
          setAnsweredFor(draftKey);
          setCheckProblem(null);
        })
        .catch((error: unknown) => mine === turn.current && setCheckProblem(problemText(error, "Verificarea nu a putut fi făcută. Încearcă din nou.")));
    }, 500);
    return () => clearTimeout(timer);
    // The form as text says whether anything changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey, checkReservation, retry]);

  const go = useCallback((to: number) => {
    setOpen(null);
    setFailure(null);
    setDropping(false);
    setIndex(to);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, []);
  useEffect(() => {
    if (last) setAttempted(true);
  }, [last]);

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

  if (problem) {
    return (
      <View className="flex-1 bg-background">
        <Bar title={RESERVATION_LABEL} onBack={back} top={insets.top} />
        <OwnerProblemView problem={problem} onRetry={load} />
      </View>
    );
  }
  if (!info || !form || !state || !draft) {
    return (
      <View className="flex-1 bg-background">
        <Bar title={RESERVATION_LABEL} onBack={back} top={insets.top} />
        <View accessibilityLabel="Se încarcă formularul" className="gap-[14px] px-[20px] pt-[12px]">
          <SkeletonBlock className="h-[4px] rounded-full" />
          <SkeletonBlock className="h-[28px] w-3/5 rounded-full" />
          <SkeletonBlock className="h-[280px] rounded-[20px]" />
        </View>
      </View>
    );
  }

  const change = (next: (current: ReservationNew) => ReservationNew) => setState((current) => (current ? next(current) : current));
  const people = (next: (current: NewContract) => NewContract) => change((s) => ({ ...s, people: next(s.people) }));
  const bilingual = Boolean(state.secondLanguage);
  const second = secondBuyerAllowed(info, form) ? info.buyer.second : null;
  const current = answeredFor === draftKey ? answer : null;
  const blocked = last && (!current || !current.canCreate);
  const step = index > 0 && index <= info.steps.length ? info.steps[index - 1] : null;
  const languageStep = index === info.steps.length + 1;

  const pickProperty = (id: string) => {
    if (picking) return;
    setPicking(true);
    store
      .fillReservationProperty({ propertyId: id, form: state.values, fill: state.fill })
      .then((filled) => {
        change((s) => withProperty(s, filled));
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
        people((p) => applyContact(p, form, target, contact, linkable));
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
    request.current = reservationRequest(request.current, draft, () => Crypto.randomUUID());
    store
      .createReservation({ ...draft, requestId: request.current.id })
      .then((created) => {
        success();
        toast.show({ message: created.warning ?? "Contract creat." });
        router.replace({ pathname: "/contracts/[id]", params: { id: created.id } });
      })
      .catch((error: unknown) => {
        // What was filled in stays; the same form sent again keeps its identifier.
        setFailure(createFailure(problemText(error, "Verifică internetul și încearcă din nou.")));
        setRetry((n) => n + 1);
      })
      .finally(() => {
        lock.current = false;
        setCreating(false);
      });
  };

  const buyerCard = (key: PartyKey, words: { label: string; title: string; linkable: boolean }, drop?: { label: string; onPress: () => void }) => (
    <PartyCard
      key={key}
      form={form}
      state={state.people}
      slot={{ target: key, label: words.label, title: words.title }}
      onField={(field, value) => people((p) => setPartyField(p, form, key, field, value))}
      onPickContact={() => setOpen({ what: "contact", target: key, linkable: words.linkable })}
      onUnlink={() => people((p) => unlinkContact(p, form, key))}
      onRead={(scan) => {
        people((p) => applyScan(p, form, key, scan));
        toast.show({ message: scan.pending.length ? "Datele au fost completate. Verifică câmpurile marcate." : "Datele din act au fost completate." });
      }}
      onConfirm={() => people((p) => confirmScan(p, form, key))}
      onSaveIdentity={(save) => people((p) => setSaveIdentity(p, form, key, save))}
      docType={{ label: info.docType.label, value: docTypeShown(state, form, key, current ?? answer, info), options: info.docType.options, onChange: (value) => change((s) => chooseDocType(s, key, value)) }}
      {...(drop ? { drop } : {})}
    />
  );
  const dropSecondBuyer = () => {
    setDropping(false);
    change((s) => forgetDocType({ ...s, people: dropSecond(s.people, "client") }, BUYER2));
  };

  const field = (item: ReservationFieldInfo) => {
    if (!fieldShown(state, item)) return null;
    const wrong = fieldProblem(answer, item.field, attempted);
    const notices = <FieldNotices key={`${item.field}-notices`} notices={fieldNotices(answer, item.field)} />;
    if (item.type === "buyer") {
      return (
        <View key={item.field} className="gap-[10px]">
          {wrong ? <Notice tone="bad">{wrong}</Notice> : null}
          {buyerCard(BUYER, info.buyer)}
          {!second ? null : !hasSecond(state.people, "client") ? (
            <Button variant="tinted" className="min-h-[52px]" onPress={() => people((p) => addSecond(p, form, "client"))}>
              {second.add}
            </Button>
          ) : (
            <>
              {buyerCard(BUYER2, second, { label: second.drop, onPress: () => (secondFilled(state.people, form, "client") ? setDropping(true) : dropSecondBuyer()) })}
              {dropping ? (
                <View accessibilityRole="alert" className="gap-[10px] rounded-[20px] bg-card p-[16px]">
                  <Text className="font-mx text-[18px] leading-[24px] text-foreground">{DROP_SECOND_QUESTION}</Text>
                  <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{DROP_SECOND_NOTE}</Text>
                  <View className="flex-row gap-[8px]">
                    <Button variant="tinted" className="min-h-[52px] flex-1" onPress={() => setDropping(false)}>
                      {DROP_SECOND_KEEP}
                    </Button>
                    <Pressable accessibilityRole="button" accessibilityLabel={`${DROP_SECOND_CONFIRM}: ${second.label.toLowerCase()}`} onPress={dropSecondBuyer} className="min-h-[52px] flex-1 items-center justify-center rounded-control bg-destructive px-[12px] py-[8px] active:opacity-80">
                      <Text className="text-center font-mb text-destructive-foreground">{DROP_SECOND_CONFIRM}</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
            </>
          )}
          {notices}
        </View>
      );
    }
    if (item.type === "options") {
      return (
        <View key={item.field} className="gap-[8px]">
          <Field label={item.label} problem={wrong}>
            <ChoiceRows label={item.label} value={valueOf(state, item.field) || null} onChange={(value) => change((s) => setValue(s, item, value))} options={item.options} />
          </Field>
          {notices}
        </View>
      );
    }
    if (item.type === "check") {
      // RZ7: a tick the CRM sends ("yes" or nothing), such as „Nu trece contul bancar în contract”.
      const on = isChecked(state, item.field);
      return (
        <View key={item.field} className="gap-[8px]">
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={item.label}
            accessibilityState={{ checked: on }}
            aria-checked={on}
            onPress={() => change((s) => setValue(s, item, on ? "" : CHECK_ON))}
            className="min-h-[48px] flex-row items-center gap-[12px] py-[6px] active:opacity-70"
          >
            <View className={cn("h-[26px] w-[26px] items-center justify-center rounded-[7px] border-[1.5px]", on ? "border-primary bg-primary" : "border-border bg-card")}>
              {on ? <Icon name="check" size={16} weight={2.4} color={colors.primaryForeground} /> : null}
            </View>
            <Text className="flex-1 font-ms text-[16px] leading-[22px] text-foreground">{item.label}</Text>
          </Pressable>
          {notices}
        </View>
      );
    }
    if (item.type === "date") {
      return (
        <View key={item.field} className="gap-[8px]">
          <DateInput label={item.label} value={valueOf(state, item.field)} onChange={(value) => change((s) => setValue(s, item, value))} problem={wrong} />
          {notices}
        </View>
      );
    }
    return (
      <View key={item.field} className="gap-[8px]">
        <TextField
          label={item.label}
          value={valueOf(state, item.field)}
          onChange={(value) => change((s) => setValue(s, item, value))}
          {...(item.placeholder ? { placeholder: item.placeholder } : {})}
          {...(item.type === "amount" ? { keyboard: "decimal-pad" as const } : {})}
          {...(wrong ? { reasons: [wrong] } : {})}
        />
        {item.field === "reservationEur" && answer?.rateLine ? <Text className="font-ms text-[14px] leading-[20px] text-muted-foreground">{answer.rateLine}</Text> : null}
        {notices}
      </View>
    );
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <Bar title={open?.what === "preview" ? "Textul contractului" : RESERVATION_LABEL} onBack={back} top={insets.top} {...(open ? {} : { action: { label: "Vezi contractul", onPress: () => setOpen({ what: "preview" }) } })} />
      {open?.what === "preview" ? (
        <ScrollView contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 12 }]}>
          <Notice>Așa arată contractul cu ce ai completat până acum. Câmpurile goale apar ca linie, iar datele actului de identitate apar ascunse.</Notice>
          {checkProblem ? (
            <>
              <Notice tone="bad">{checkProblem}</Notice>
              <Button variant="tinted" className="min-h-[48px]" onPress={() => setRetry((n) => n + 1)}>
                Încearcă din nou
              </Button>
            </>
          ) : !answer ? (
            <View accessibilityLabel="Se pregătește textul" className="gap-[8px]">
              <SkeletonBlock className="h-[20px] rounded-full" />
              <SkeletonBlock className="h-[20px] w-4/5 rounded-full" />
              <SkeletonBlock className="h-[240px] rounded-[20px]" />
            </View>
          ) : (
            <View className="gap-[8px] rounded-[20px] bg-card p-[16px]" style={current ? undefined : { opacity: 0.6 }}>
              {answer.text.map((line, i) =>
                line.trim() ? (
                  <Text key={i} selectable className="font-m text-[15px] leading-[23px] text-foreground">
                    {line}
                  </Text>
                ) : (
                  <View key={i} className="h-[6px]" />
                ),
              )}
            </View>
          )}
          <Button variant="tinted" className="min-h-[52px]" onPress={() => setOpen(null)}>
            Înapoi la formular
          </Button>
        </ScrollView>
      ) : open ? (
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
                  change(withoutProperty);
                  setOpen(null);
                },
              }}
              emptyText="Nicio proprietate găsită."
            />
          ) : open.what === "language" ? (
            <Picker
              title="A doua limbă"
              placeholder="Caută limba"
              load={async (q) => languageChoices(form, q).map((language) => ({ id: language.code, label: language.name, detail: language.nativeName }))}
              onPick={(row) => {
                change((s) => ({ ...s, secondLanguage: row.id }));
                setOpen(null);
              }}
              onClose={() => setOpen(null)}
              none={{
                label: form.noLanguageLabel,
                onPress: () => {
                  change((s) => ({ ...s, secondLanguage: null }));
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
            <Steps titles={titles} index={index} />

            {index === 0 ? (
              <>
                {info.note ? <Notice tone="warn">{info.note}</Notice> : null}
                {info.templates.length === 0 ? (
                  <Notice tone="bad">Șablonul documentului nu este disponibil.</Notice>
                ) : info.templates.length > 1 ? (
                  <Field label="Șablon">
                    <ChoiceRows label="Șablon" value={state.templateId} onChange={(templateId) => change((s) => ({ ...s, templateId }))} options={info.templates.map((t) => ({ value: t.id, label: t.name }))} />
                  </Field>
                ) : (
                  <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">Șablon: {info.templates[0]!.name}</Text>
                )}
                <PickRow label="Proprietate" value={state.propertyLabel ?? "Fără proprietate"} onPress={() => setOpen({ what: "property" })} />
                <Notice>Proprietatea aleasă completează adresa, etajul, camerele și prețul în euro, fără să schimbe ce ai scris tu.</Notice>
              </>
            ) : null}

            {step
              ? step.sections.map((section) => (
                  <View key={section.key} className="gap-[14px]">
                    {step.sections.length > 1 || section.title !== step.title ? (
                      <Text accessibilityRole="header" className="font-mx text-[18px] leading-[24px] text-foreground">
                        {section.title}
                      </Text>
                    ) : null}
                    {section.fields.map(field)}
                  </View>
                ))
              : null}

            {languageStep ? (
              <>
                <PickRow label="A doua limbă" value={languageName(form, state.secondLanguage ?? undefined)} onPress={() => setOpen({ what: "language" })} />
                <Notice>
                  {bilingual
                    ? `Contractul va fi în română și în ${(form.languages.find((l) => l.code === state.secondLanguage)?.name ?? "").toLowerCase()}. ${form.texts.translationWait} Înainte de trimiterea la semnat, verifici traducerea în fișa contractului.`
                    : "Opțional. Fără a doua limbă, contractul este doar în română."}
                </Notice>
              </>
            ) : null}

            {last ? (
              <>
                <View className="overflow-hidden rounded-[20px] bg-card">
                  {reservationReview(state, form, info, current, languageName(form, state.secondLanguage ?? undefined)).map((row, i) => (
                    <Fact key={`${row.label}-${i}`} label={row.label} value={row.value} first={i === 0} />
                  ))}
                </View>
                <Button variant="tinted" className="min-h-[52px]" onPress={() => setOpen({ what: "preview" })}>
                  Vezi contractul
                </Button>
                {checkProblem ? (
                  <>
                    <Notice tone="bad">{checkProblem}</Notice>
                    <Button variant="tinted" className="min-h-[48px]" onPress={() => setRetry((n) => n + 1)}>
                      Verifică din nou
                    </Button>
                  </>
                ) : !current ? (
                  <View accessibilityLabel="Se verifică datele" className="gap-[8px]">
                    <SkeletonBlock className="h-[48px] rounded-[16px]" />
                  </View>
                ) : current.errors.length > 0 ? (
                  <View accessibilityRole="alert" className="gap-[4px] rounded-[16px] bg-card p-[14px]">
                    <Text className="font-mb text-[15px] leading-[21px] text-foreground">Mai este de completat</Text>
                    {current.errors.map((error) => {
                      const to = stepOfField(info, error.field);
                      return (
                        <Pressable key={`${error.field}-${error.message}`} accessibilityRole="button" accessibilityLabel={`${error.message} Mergi la câmp`} disabled={to === null} onPress={() => to !== null && go(to)} className="min-h-[44px] justify-center active:opacity-70">
                          <Text className="font-ms text-[14px] leading-[20px] text-destructive">{error.message}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
                {current && current.problems.some((sentence) => !current.errors.some((error) => error.message === sentence)) ? (
                  <View accessibilityRole="alert" className="gap-[8px] rounded-[16px] bg-card p-[14px]">
                    {current.problems
                      .filter((sentence) => !current.errors.some((error) => error.message === sentence))
                      .map((sentence) => (
                        <Text key={sentence} className="font-ms text-[14px] leading-[20px] text-destructive">
                          {sentence}
                        </Text>
                      ))}
                  </View>
                ) : null}
                {current?.notes.map((note) => <Notice key={note}>{note}</Notice>)}
                <FieldNotices notices={(current?.notices ?? []).filter((notice) => notice.tone !== "info")} />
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
              <Button className="min-h-[52px] flex-[2]" accessibilityLabel={`Continuă la pasul următor: ${titles[index + 1]}`} onPress={() => go(index + 1)}>
                Continuă
              </Button>
            )}
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}

/** Where the agent is: „Pasul 2 din 8”, the step's name and a bar per step. */
function Steps({ titles, index }: { titles: readonly string[]; index: number }) {
  return (
    <View className="gap-[8px]" accessibilityRole="header" accessibilityLabel={`${reservationStepLabel(titles, index)}: ${titles[index]}`}>
      <View className="flex-row gap-[4px]">
        {titles.map((title, i) => (
          <View key={title} className={cn("h-[4px] flex-1 rounded-full", i <= index ? "bg-brass-text" : "bg-secondary")} />
        ))}
      </View>
      <Text className="font-ms text-[13px] leading-[18px] text-muted-foreground">{reservationStepLabel(titles, index)}</Text>
      <Text className="font-mx tracking-[-0.6px] text-[24px] leading-[30px] text-foreground">{titles[index]}</Text>
    </View>
  );
}

/** What the CRM says under a field: a plain line, a warning, or a red box with its title and, for the administrator, a button. */
function FieldNotices({ notices }: { notices: readonly ReservationNotice[] }) {
  return (
    <>
      {notices.map((notice) => {
        const tone = noticeTone(notice);
        const action = notice.action;
        if (tone !== "bad") {
          const line = (
            <Text key={`${notice.field}-${notice.text}`} accessibilityRole={tone === "warn" ? "alert" : undefined} className={cn("font-ms text-[14px] leading-[20px]", tone === "warn" ? "text-brass-text" : "text-muted-foreground")}>
              {notice.text}
            </Text>
          );
          // RZ7: a warning can carry a button too (the administrator's „Deschide Setări agenție”); it stays a warning, not a red box.
          return action ? (
            <View key={`${notice.field}-${notice.text}`} className="gap-[8px]">
              {line}
              <Button variant="tinted" className="min-h-[48px]" onPress={() => void Linking.openURL(action.url).catch(() => undefined)}>
                {action.label}
              </Button>
            </View>
          ) : line;
        }
        return (
          <View key={`${notice.field}-${notice.text}`} accessibilityRole="alert" className="gap-[8px] rounded-[16px] border-[1.5px] border-destructive bg-card p-[14px]">
            {notice.title ? <Text className="font-mb text-[15px] leading-[21px] text-destructive">{notice.title}</Text> : null}
            <Text className="font-ms text-[14px] leading-[20px] text-foreground">{notice.text}</Text>
            {action ? (
              <Button variant="tinted" className="min-h-[48px]" onPress={() => void Linking.openURL(action.url).catch(() => undefined)}>
                {action.label}
              </Button>
            ) : null}
          </View>
        );
      })}
    </>
  );
}

/** A day typed as ZZ.LL.AAAA; the form gets it only once it is a whole, real day. */
function DateInput({ label, value, onChange, problem }: { label: string; value: string; onChange: (value: string) => void; problem: string | null }) {
  const [text, setText] = useState(dateShown(value));
  useEffect(() => {
    // The value changed elsewhere (a property filled it in): show it.
    setText((typed) => (dateTyped(typed) === value ? typed : dateShown(value)));
  }, [value]);
  return (
    <TextField
      label={label}
      value={text}
      onChange={(typed) => {
        const clean = dateMask(typed);
        setText(clean);
        onChange(dateTyped(clean));
      }}
      placeholder="ZZ.LL.AAAA"
      keyboard="number-pad"
      {...(problem ? { reasons: [problem] } : {})}
    />
  );
}

/** The top row: back goes one step back before it leaves the form. */
function Bar({ title, onBack, top, action }: { title: string; onBack: () => void; top: number; action?: { label: string; onPress: () => void } }) {
  const colors = useThemeColors();
  return (
    <View className="flex-row items-center gap-[4px] bg-background pl-[10px] pr-[12px]" style={{ paddingTop: top + 10 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Înapoi" onPress={onBack} className="h-[44px] w-[44px] items-center justify-center rounded-full active:opacity-60">
        <Icon name="left" size={22} color={colors.foreground} weight={2.2} />
      </Pressable>
      <Text accessibilityRole="header" className="min-w-0 flex-1 font-mx tracking-[-0.55px] text-[20px] leading-[26px] text-foreground" numberOfLines={1}>
        {title}
      </Text>
      {action ? (
        <Pressable accessibilityRole="button" onPress={action.onPress} className="min-h-[44px] min-w-[44px] items-center justify-center px-[8px] active:opacity-70">
          <Text className="font-mb text-[14px] leading-[20px] text-brass-text">{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
