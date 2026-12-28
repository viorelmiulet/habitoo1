// „Contract nou”: the form the agent fills in on the phone, as plain data. The rules themselves (which parties a type
// has, the defaults, what a property fills in, every check) come from the CRM with the form and with each answer;
// this file only keeps what was typed, step by step. Nothing here is written to the phone's storage: the form lives
// in the screen's memory and is gone when the app closes.
import type {
  CheckMobileContractDraftOutput,
  CreateMobileContractInput,
  GetMobileContractContactOutput,
  GetMobileContractFormOutput,
  GetMobileContractPropertyOutput,
  ScanMobileContractIdentityOutput,
} from "./api.gen";

export type ContractDraft = CreateMobileContractInput;
export type ContractKind = ContractDraft["kind"];
export type PartyTarget = keyof ContractDraft["parties"];
export type DraftParty = NonNullable<ContractDraft["parties"][PartyTarget]>;
/** The second person of a side is addressed as the side's name with „2” at the end; `PartyKey` is either person. */
export type SecondKey = `${PartyTarget}2`;
export type PartyKey = PartyTarget | SecondKey;
export type DocType = NonNullable<DraftParty["docType"]>;
type RawForm = GetMobileContractFormOutput;
type RawKind = RawForm["kinds"][number];
export type ContractKindInfo = Omit<RawKind, "kind" | "slots" | "startTarget"> & {
  kind: ContractKind;
  slots: (Omit<RawKind["slots"][number], "target"> & { target: PartyTarget })[];
  startTarget: PartyTarget;
};
type Prefill<T extends { classic: { negotiable: string } }> = Omit<T, "classic"> & { classic: Omit<T["classic"], "negotiable"> & { negotiable: "DA" | "NU" } };
export type ContractPropertyPrefill = Prefill<GetMobileContractPropertyOutput>;
export type ContractContactPrefill = GetMobileContractContactOutput;
export type ContractForm = Omit<RawForm, "kinds" | "defaults" | "start"> & {
  kinds: ContractKindInfo[];
  defaults: { classic: ContractDraft["classic"]; c5: ContractDraft["c5"]; party: DraftParty };
  start: Omit<RawForm["start"], "property"> & { property: ContractPropertyPrefill | null };
};
export type IdentityScan = Omit<ScanMobileContractIdentityOutput, "docType" | "addressSource"> & { docType: DocType | null; addressSource: NonNullable<DraftParty["addressSource"]> | null };
export type DraftCheck = CheckMobileContractDraftOutput;
export type InventoryItem = ContractDraft["classic"]["inventory"][number];

const KINDS: readonly ContractKind[] = ["rent_agreement", "exclusive_representation", "commission", "loan_for_use", "viewing"];
const TARGETS: readonly PartyTarget[] = ["landlord", "tenant", "beneficiary", "client", "lender", "borrower"];
const DOC_TYPES: readonly DocType[] = ["ci", "cei", "pasaport", "permis_sedere", "altul"];
const known = <T extends string>(all: readonly T[], value: string): value is T => (all as readonly string[]).includes(value);
const yesNo = (value: string): "DA" | "NU" => (value === "NU" ? "NU" : "DA");

export const readPropertyPrefill = (raw: GetMobileContractPropertyOutput): ContractPropertyPrefill => ({ ...raw, classic: { ...raw.classic, negotiable: yesNo(raw.classic.negotiable) } });

/** What the CRM sent, kept to what this version of the app knows: a type or a party added later is left out. */
export function readContractForm(raw: RawForm): ContractForm {
  const party = raw.defaults.party;
  const { docType: _d, addressSource: _a, ...plainParty } = party;
  return {
    ...raw,
    kinds: raw.kinds.flatMap((info) => {
      const { kind, startTarget } = info;
      if (!known(KINDS, kind) || !known(TARGETS, startTarget)) return [];
      const slots = info.slots.flatMap((slot) => (known(TARGETS, slot.target) ? [{ ...slot, target: slot.target }] : []));
      return slots.length === info.slots.length ? [{ ...info, kind, startTarget, slots }] : [];
    }),
    defaults: { classic: { ...raw.defaults.classic, negotiable: yesNo(raw.defaults.classic.negotiable) }, c5: raw.defaults.c5, party: plainParty },
    start: { ...raw.start, property: raw.start.property ? readPropertyPrefill(raw.start.property) : null },
  };
}

export function readScan(raw: ScanMobileContractIdentityOutput): IdentityScan {
  return {
    ...raw,
    docType: raw.docType && known(DOC_TYPES, raw.docType) ? raw.docType : null,
    addressSource: raw.addressSource === "act" || raw.addressSource === "certificat_domiciliu" || raw.addressSource === "manual" ? raw.addressSource : null,
  };
}

const PARTY_TEXT = ["fullName", "cnp", "citizenship", "idSeries", "idNumber", "idIssuer", "idIssuedOn", "birthDate", "address", "email", "phone"] as const;
export type PartyField = "fullName" | "cnp" | "citizenship" | "idSeries" | "idNumber" | "idIssuer" | "idIssuedOn" | "birthDate" | "address" | "email" | "phone";

/** What the screen shows beside a party and never sends: who it is linked to and what the reading of the ID said. */
export interface PartyInfo {
  contactName: string | null;
  /** The agent may save the ID on the client's sheet. */
  canSaveIdentity: boolean;
  storedNote: string | null;
  verified: string[];
  reasons: Record<string, string[]>;
  warnings: string[];
  needsAddressNote: string | null;
}

export interface NewContract {
  draft: ContractDraft;
  propertyLabel: string | null;
  /** The properties chosen for a viewing contract, with their names. */
  viewing: { id: string; label: string }[];
  info: Partial<Record<PartyKey, PartyInfo>>;
  /** The contact the form was opened from, placed in each type's own party when the type is chosen. */
  startContact: ContractContactPrefill | null;
  /** A lead without a contact in the CRM: its name, email and phone. */
  startPerson: { fullName: string; email: string; phone: string } | null;
}

const NO_INFO: PartyInfo = { contactName: null, canSaveIdentity: false, storedNote: null, verified: [], reasons: {}, warnings: [], needsAddressNote: null };
export const secondKey = (target: PartyTarget): SecondKey => `${target}2`;
const isSecondKey = (key: PartyKey): key is SecondKey => key.endsWith("2");
const sideOf = (key: PartyKey): PartyTarget => (isSecondKey(key) ? (key.slice(0, -1) as PartyTarget) : key);
export const partyInfo = (state: NewContract, key: PartyKey): PartyInfo => state.info[key] ?? NO_INFO;
export const partyOf = (state: NewContract, form: ContractForm, key: PartyKey): DraftParty =>
  (isSecondKey(key) ? state.draft.second?.[sideOf(key)] : state.draft.parties[key]) ?? form.defaults.party;
export const kindInfo = (form: ContractForm, kind: ContractKind): ContractKindInfo => form.kinds.find((k) => k.kind === kind) ?? form.kinds[0]!;

const withParty = (state: NewContract, form: ContractForm, key: PartyKey, change: (party: DraftParty) => DraftParty): NewContract => {
  if (!isSecondKey(key)) return { ...state, draft: { ...state.draft, parties: { ...state.draft.parties, [key]: change(partyOf(state, form, key)) } } };
  const side = sideOf(key);
  const current = state.draft.second?.[side];
  // A second person the agent gave up does not come back from a reading of the ID or a contact that arrives later.
  if (!current) return state;
  return { ...state, draft: { ...state.draft, second: { ...state.draft.second, [side]: change(current) } } };
};
const withInfo = (state: NewContract, key: PartyKey, info: Partial<PartyInfo>): NewContract =>
  isSecondKey(key) && !state.draft.second?.[sideOf(key)] ? state : { ...state, info: { ...state.info, [key]: { ...partyInfo(state, key), ...info } } };

/* ----- the second person of a side ----- */

export const hasSecond = (state: NewContract, target: PartyTarget): boolean => Boolean(state.draft.second?.[target]);

/** „Adaugă al doilea …”: an empty second person, only where the CRM says the side admits one. */
export function addSecond(state: NewContract, form: ContractForm, target: PartyTarget): NewContract {
  const allowed = kindInfo(form, state.draft.kind).slots.some((slot) => slot.target === target && slot.second);
  if (!allowed || hasSecond(state, target)) return state;
  return { ...state, draft: { ...state.draft, second: { ...state.draft.second, [target]: form.defaults.party } } };
}

/** „Renunță la a doua persoană”: everything about it goes, and the request is again the one of a single person. */
export function dropSecond(state: NewContract, target: PartyTarget): NewContract {
  const { [target]: _gone, ...others } = state.draft.second ?? {};
  const { second: _all, ...draft } = state.draft;
  const { [secondKey(target)]: _info, ...info } = state.info;
  return { ...state, info, draft: Object.keys(others).length ? { ...draft, second: others } : draft };
}

/** Something was filled in for the second person, so giving it up asks first. */
export function secondFilled(state: NewContract, form: ContractForm, target: PartyTarget): boolean {
  const party = state.draft.second?.[target];
  if (!party) return false;
  const blank = form.defaults.party;
  return Boolean(party.contactId) || party.scanned === true || PARTY_TEXT.some((field) => party[field].trim() !== blank[field].trim());
}
export const DROP_SECOND_QUESTION = "Renunți la a doua persoană?";
export const DROP_SECOND_NOTE = "Datele completate pentru ea se șterg din formular.";
export const DROP_SECOND_CONFIRM = "Renunță";
export const DROP_SECOND_KEEP = "Păstrează";

/** The form as it opens: the first type, its first template, the site's defaults, and what the screen was opened from. */
export function startContract(form: ContractForm): NewContract {
  const first = form.kinds[0]!;
  let state: NewContract = {
    draft: {
      kind: first.kind,
      templateId: first.templates[0]?.id ?? "",
      ...(form.start.leadId ? { leadId: form.start.leadId } : {}),
      classic: form.defaults.classic,
      c5: form.defaults.c5,
      parties: {},
    },
    propertyLabel: null,
    viewing: [],
    info: {},
    startContact: form.start.contact,
    startPerson: form.start.person ?? null,
  };
  if (form.start.property) state = applyProperty(state, form, form.start.property);
  return chooseKind(state, form, first.kind);
}

/** Another type keeps everything typed so far; the contact the form was opened from goes to that type's own party. */
export function chooseKind(state: NewContract, form: ContractForm, kind: ContractKind): NewContract {
  const info = kindInfo(form, kind);
  const sameKind = state.draft.kind === kind;
  let next: NewContract = { ...state, draft: { ...state.draft, kind, templateId: sameKind && info.templates.some((t) => t.id === state.draft.templateId) ? state.draft.templateId : (info.templates[0]?.id ?? "") } };
  if (partyOf(next, form, info.startTarget).fullName.trim()) return next;
  const start = state.startContact;
  const person = state.startPerson;
  if (start) next = applyContact(next, form, info.startTarget, start, info.slots.find((slot) => slot.target === info.startTarget)?.linkable ?? false);
  else if (person) next = withParty(next, form, info.startTarget, (party) => ({ ...party, fullName: person.fullName, email: person.email || party.email, phone: person.phone || party.phone }));
  return next;
}

const transaction = (value: string): "sale" | "rent" => (value === "închiriere" ? "rent" : "sale");

/** Choosing a property fills in what the site fills in; `null` takes the property off and keeps what was typed. */
export function applyProperty(state: NewContract, form: ContractForm, property: ContractPropertyPrefill | null): NewContract {
  if (!property) {
    const { propertyId: _gone, ...draft } = state.draft;
    return { ...state, draft, propertyLabel: null };
  }
  const { classic, c5 } = state.draft;
  let next: NewContract = {
    ...state,
    propertyLabel: property.label,
    draft: {
      ...state.draft,
      propertyId: property.id,
      classic: { ...classic, rent: property.classic.rent, currency: property.classic.currency, commission: property.classic.commission, negotiable: property.classic.negotiable, exclusiveProperty: property.classic.exclusiveProperty },
      c5: { ...c5, commission: property.c5.commission[transaction(c5.transactionType)] || c5.commission, propertyAddress: property.c5.propertyAddress || c5.propertyAddress },
    },
  };
  const owner = property.owner;
  if (owner) {
    // The owner is the landlord of a rental and the beneficiary of an exclusive contract.
    const fill = (party: DraftParty): DraftParty => ({ ...party, fullName: owner.fullName || party.fullName, email: owner.email || party.email, phone: owner.phone || party.phone });
    next = withParty(next, form, "landlord", fill);
    next = withInfo(withParty(next, form, "beneficiary", (party) => ({ ...fill(party), contactId: owner.id, saveIdentity: false })), "beneficiary", { ...NO_INFO, contactName: owner.fullName });
  }
  return next;
}

/** A contact chosen for a party: name, email and phone, plus what their sheet holds besides the ID numbers. */
export function applyContact(state: NewContract, form: ContractForm, target: PartyKey, contact: ContractContactPrefill, linkable: boolean): NewContract {
  const identity = contact.identity;
  const next = withParty(state, form, target, (party) => {
    const { contactId: _c, scanned: _s, pending: _p, needsAddress: _n, scannedAddress: _a, saveIdentity: _i, ...kept } = party;
    return {
      ...kept,
      fullName: identity?.fullName || contact.fullName || party.fullName,
      email: contact.email || party.email,
      phone: contact.phone || party.phone,
      ...(identity
        ? {
            address: identity.address || party.address,
            citizenship: identity.citizenship || party.citizenship,
            idIssuer: identity.idIssuer || party.idIssuer,
            idIssuedOn: identity.idIssuedOn || party.idIssuedOn,
            birthDate: identity.birthDate || party.birthDate,
            // The numbers on the sheet are filled in by the CRM when the contract is created.
            cnp: "",
            idSeries: "",
            idNumber: "",
          }
        : {}),
      ...(linkable ? { contactId: contact.id } : {}),
    };
  });
  return withInfo(next, target, { ...NO_INFO, contactName: linkable ? contact.fullName : null, canSaveIdentity: linkable && contact.canAccessIdentity, storedNote: linkable ? contact.storedNote : null });
}

/** Takes the contact off a party; what was typed stays. */
export function unlinkContact(state: NewContract, form: ContractForm, target: PartyKey): NewContract {
  const next = withParty(state, form, target, ({ contactId: _c, saveIdentity: _s, ...party }) => party);
  return withInfo(next, target, { contactName: null, canSaveIdentity: false, storedNote: null });
}

export function setPartyField(state: NewContract, form: ContractForm, target: PartyKey, field: PartyField, value: string): NewContract {
  return withParty(state, form, target, (party) => ({ ...party, [field]: field === "cnp" ? value.replace(/\D/g, "").slice(0, 13) : value }));
}

const SCAN_FIELDS = ["fullName", "cnp", "idSeries", "idNumber", "idIssuer", "idIssuedOn", "birthDate", "address", "citizenship"] as const;

/** What the ID said goes into the party; the fields the CRM marked wait for the agent's „Am verificat datele”. */
export function applyScan(state: NewContract, form: ContractForm, target: PartyKey, scan: IdentityScan): NewContract {
  if (!scan.read) return state;
  const info = partyInfo(state, target);
  const next = withParty(state, form, target, (party) => {
    const filled = { ...party };
    for (const field of SCAN_FIELDS) {
      const value = scan.values[field];
      if (value) filled[field] = value;
    }
    const source = scan.addressSource ?? party.addressSource;
    return {
      ...filled,
      ...(scan.docType ? { docType: scan.docType } : {}),
      ...(source ? { addressSource: source } : {}),
      scanned: true,
      pending: scan.pending.map((p) => p.field),
      needsAddress: scan.needsAddress,
      scannedAddress: filled.address,
      // After a reading, saving to the client's sheet is on; it happens only when the contract is created.
      saveIdentity: Boolean(party.contactId) && info.canSaveIdentity,
    };
  });
  return withInfo(next, target, {
    storedNote: null,
    verified: scan.verified,
    reasons: Object.fromEntries(scan.pending.map((p) => [p.field, p.reasons])),
    warnings: scan.warnings,
    needsAddressNote: scan.needsAddressNote,
  });
}

/** „Salvează datele și pe fișa clientului”, for either person of a side. */
export const setSaveIdentity = (state: NewContract, form: ContractForm, key: PartyKey, saveIdentity: boolean): NewContract => withParty(state, form, key, (party) => ({ ...party, saveIdentity }));

/** „Am verificat datele”: nothing is left to check. */
export function confirmScan(state: NewContract, form: ContractForm, target: PartyKey): NewContract {
  return withInfo(withParty(state, form, target, (party) => ({ ...party, pending: [] })), target, { reasons: {} });
}

export function fieldBadge(state: NewContract, form: ContractForm, target: PartyKey, field: string): "pending" | "verified" | null {
  if (partyOf(state, form, target).pending?.includes(field)) return "pending";
  return partyInfo(state, target).verified.includes(field) ? "verified" : null;
}

/** A party still waits for the agent: marked fields, or a chip card without the address. */
export function partyWaits(state: NewContract, form: ContractForm, target: PartyKey): boolean {
  const party = partyOf(state, form, target);
  return (party.pending?.length ?? 0) > 0 || (party.needsAddress === true && !party.address.trim());
}

/* ----- steps ----- */

export type StepKey = "kind" | "property" | "parties" | "terms" | "inventory" | "language" | "review";
export const STEP_TITLES: Record<StepKey, string> = {
  kind: "Tipul contractului", property: "Proprietatea", parties: "Părțile", terms: "Condițiile", inventory: "Inventarul", language: "A doua limbă", review: "Verificarea finală",
};
export function contractSteps(info: ContractKindInfo): StepKey[] {
  return ["kind", "property", "parties", "terms", ...(info.inventory ? (["inventory"] as const) : []), "language", "review"];
}
export const stepLabel = (steps: readonly StepKey[], index: number) => `Pasul ${index + 1} din ${steps.length}`;

/* ----- small rules of the fields ----- */

export const digits = (value: string) => value.replace(/\D/g, "");
export const decimal = (value: string) => value.replace(/[^\d.]/g, "");

const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** The languages that answer a search, by Romanian or native name, without diacritics. */
export function languageChoices(form: ContractForm, query: string) {
  const q = plain(query.trim());
  return form.languages.filter((language) => !q || plain(`${language.name} ${language.nativeName}`).includes(q));
}
export function languageName(form: ContractForm, code: string | undefined): string {
  const language = form.languages.find((l) => l.code === code);
  return language ? `${language.name} · ${language.nativeName}` : form.noLanguageLabel;
}

export const newInventoryItem = (conditions: readonly string[]): InventoryItem => ({ name: "", quantity: 1, condition: conditions[0] ?? "Nou", notes: "" });
export const inventoryCount = (count: number) => (count === 0 ? "Niciun articol" : count === 1 ? "Un articol" : `${count} articole`);
/** Rows without a name are not part of the inventory, as on the site. */
export const namedItems = (items: readonly InventoryItem[]) => items.filter((item) => item.name.trim());

export function toggleViewing(state: NewContract, property: { id: string; label: string }): NewContract {
  const on = state.viewing.some((p) => p.id === property.id);
  const viewing = on ? state.viewing.filter((p) => p.id !== property.id) : [...state.viewing, property];
  return { ...state, viewing, draft: { ...state.draft, c5: { ...state.draft.c5, viewingPropertyIds: viewing.map((p) => p.id) } } };
}

/* ----- the final check and the request ----- */

/** What the last step shows before „Creează contractul”. ID numbers are never written out: only whether they are filled in. */
export function reviewRows(state: NewContract, form: ContractForm): { label: string; value: string }[] {
  const { draft } = state;
  const info = kindInfo(form, draft.kind);
  const classic = draft.classic;
  const rows: { label: string; value: string }[] = [
    { label: "Tip", value: info.label },
    { label: "Șablon", value: info.templates.find((t) => t.id === draft.templateId)?.name ?? "Niciun șablon" },
  ];
  if (draft.kind === "viewing") rows.push({ label: "Imobile vizionate", value: state.viewing.length ? state.viewing.map((p) => p.label).join("; ") : "Niciunul" });
  else rows.push({ label: "Proprietate", value: state.propertyLabel ?? (draft.kind === "rent_agreement" && classic.manualPropertyAddress.trim() ? classic.manualPropertyAddress.trim() : "Fără proprietate") });
  const person = (label: string, key: PartyKey) => {
    const party = partyOf(state, form, key);
    const stored = partyInfo(state, key).storedNote !== null;
    const id = party.cnp || party.idSeries || party.idNumber ? "act completat" : stored ? "act din fișa clientului" : "fără date de act";
    rows.push({ label, value: party.fullName.trim() ? `${party.fullName.trim()} · ${id}` : "Necompletat" });
  };
  for (const slot of info.slots) {
    person(slot.label, slot.target);
    if (slot.second && hasSecond(state, slot.target)) person(slot.second.label, secondKey(slot.target));
  }
  if (draft.kind === "rent_agreement") {
    rows.push({ label: "Chirie lunară", value: classic.rent ? `${classic.rent} ${classic.currency}` : "Necompletată" });
    if (classic.deposit) rows.push({ label: "Garanție", value: `${classic.deposit} ${classic.currency}` });
    if (classic.durationMonths) rows.push({ label: "Durată", value: `${classic.durationMonths} luni` });
    if (classic.startDate) rows.push({ label: "Data începerii", value: classic.startDate });
    rows.push({ label: "Inventar", value: classic.includeInventory ? inventoryCount(namedItems(classic.inventory).length) : "Fără proces-verbal" });
  } else if (draft.kind === "exclusive_representation") {
    rows.push({ label: "Comision", value: classic.commission ? `${classic.commission}%` : "Necompletat" });
    rows.push({ label: "Durată", value: `${classic.durationMonths || "6"} luni` });
    if (classic.exclusiveProperty.price) rows.push({ label: "Preț", value: `${classic.exclusiveProperty.price} ${classic.exclusiveProperty.currency}` });
  } else if (draft.kind === "loan_for_use") {
    rows.push({ label: "Durată", value: draft.c5.loanIndefinite ? "Nedeterminată" : `${draft.c5.loanMonths || "12"} luni` });
    rows.push({ label: "Scopul folosinței", value: draft.c5.usePurpose });
  } else {
    rows.push({ label: "Comision", value: draft.c5.commission.trim() || "Necompletat" });
    rows.push({ label: "Tipul tranzacției", value: draft.c5.transactionType });
  }
  rows.push({ label: "A doua limbă", value: languageName(form, draft.secondLanguage) });
  return rows;
}

/**
 * The same form sent again keeps its identifier, so a second tap or a retry after a dropped connection does not make
 * a second contract; a changed form is a new request.
 */
export function requestFor(last: { payload: string; id: string } | null, draft: ContractDraft, newId: () => string): { payload: string; id: string } {
  const { requestId: _old, ...rest } = draft;
  const payload = JSON.stringify(rest);
  return last?.payload === payload ? last : { payload, id: newId() };
}

export const CREATE_LABEL = "Creează contractul";
export const createLabel = (busy: boolean, bilingual: boolean) => (busy ? (bilingual ? "Se traduce contractul…" : "Se creează…") : CREATE_LABEL);
export const CREATE_FAILED = "Contractul nu a fost creat.";
export const CREATE_KEPT = "Datele completate au rămas în formular.";
/** What the screen says when the creation did not go through: the CRM's sentence, and that nothing was lost. */
export const createFailure = (sentence: string) => `${CREATE_FAILED} ${sentence} ${CREATE_KEPT}`.replace(/\s+/g, " ");

/* ----- the photograph of the ID ----- */

/** The longest a photograph may be as text, so that two sides and a certificate fit in one request. */
export const ID_PHOTO_BUDGET = 300_000;
export const ID_PHOTO_STEPS: readonly { edge: number; quality: number }[] = [{ edge: 1600, quality: 0.7 }, { edge: 1280, quality: 0.6 }, { edge: 1280, quality: 0.45 }, { edge: 1024, quality: 0.45 }, { edge: 900, quality: 0.35 }];
export const ID_PHOTO_TOO_BIG = "Fotografia este prea mare. Fotografiază actul mai de aproape, pe un fundal simplu.";
export const ID_PHOTO_FAILED = "Fotografia nu a putut fi pregătită. Încearcă din nou.";

/**
 * Makes the photograph small enough to send and removes every file on the way: the one the camera or the library
 * left, and each smaller copy, whether the work ends well, fails, or the agent backs out. What stays is text in memory.
 */
export async function shrinkIdPhoto(
  original: string | null,
  render: (step: { edge: number; quality: number }) => Promise<{ uri: string; base64: string }>,
  remove: (uri: string) => Promise<void>,
  budget: number = ID_PHOTO_BUDGET,
): Promise<string | null> {
  const made: string[] = original ? [original] : [];
  try {
    if (!original) return null;
    for (const step of ID_PHOTO_STEPS) {
      const copy = await render(step);
      made.push(copy.uri);
      if (copy.base64.length <= budget) return copy.base64;
    }
    return null;
  } finally {
    for (const uri of new Set(made)) await remove(uri).catch(() => undefined);
  }
}
