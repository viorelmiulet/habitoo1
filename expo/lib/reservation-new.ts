// „Contract de rezervare” on the phone: what the agent filled in, as plain data. Every rule (which fields a choice
// opens, the defaults, what is missing, the equivalent in lei, the warnings, the text of the contract) comes from
// the CRM with the form and with each check; this file only keeps what was typed. The buyer and the second buyer are
// held exactly like the parties of every other type (lib/contract-new.ts). Nothing is written to the phone's storage.
import type { CheckMobileReservationOutput, CreateMobileReservationInput, GetMobileReservationFormOutput } from "./api.gen";
import { applyContact, type ContractForm, type ContractKind, type DocType, type DraftParty, hasSecond, type NewContract, partyInfo, partyOf, type PartyKey } from "./contract-new";

export type ReservationInfo = GetMobileReservationFormOutput;
export type ReservationDraft = CreateMobileReservationInput;
export type ReservationValues = ReservationDraft["form"];
export type ReservationAnswer = CheckMobileReservationOutput;
export type ReservationStep = ReservationInfo["steps"][number];
export type ReservationFieldInfo = ReservationStep["sections"][number]["fields"][number];
export type ReservationNotice = ReservationAnswer["notices"][number];
type ValueKey = keyof ReservationValues;

/** The type the CRM's list of filters gets only when this version says it knows it. */
export const RESERVATION_KNOWS = "reservation";
/** RZ7: what this version tells the CRM it can draw, so that the form comes with its ticks (a value of "yes" or nothing). */
export const RESERVATION_FORM_KNOWS = ["check"];
export const CHECK_ON = "yes";
export const isChecked = (state: ReservationNew, field: string): boolean => valueOf(state, field) === CHECK_ON;
export const RESERVATION_LABEL = "Contract de rezervare";
export const BUYER: PartyKey = "client";
export const BUYER2: PartyKey = "client2";
const DOC_TYPES: readonly DocType[] = ["ci", "cei", "pasaport", "permis_sedere", "altul"];
const docType = (value: string | null | undefined): DocType | undefined => DOC_TYPES.find((type) => type === value);

export interface ReservationNew {
  values: ReservationValues;
  templateId: string;
  propertyId: string | null;
  propertyLabel: string | null;
  /** What the chosen property filled in, so that another property replaces only that and never what was typed. */
  fill: Record<string, string | undefined>;
  secondLanguage: string | null;
  leadId: string | null;
  /** The buyer and the second buyer, kept like any other type's „client” side. */
  people: NewContract;
  /** „Tip act” chosen by the agent; it wins over what a reading of the ID or the client's sheet says. */
  docChosen: Partial<Record<PartyKey, DocType>>;
}

/** A type of the ordinary form whose „client” side admits a second person: the buyer's side borrows its rules. */
const carrier = (form: ContractForm): ContractKind | null =>
  form.kinds.find((kind) => kind.slots.some((slot) => slot.target === "client" && slot.second))?.kind ?? form.kinds.find((kind) => kind.slots.some((slot) => slot.target === "client"))?.kind ?? null;
/** The buyer's side can hold a second buyer only when both the reservation form and the borrowed side admit one. */
export const secondBuyerAllowed = (info: ReservationInfo, form: ContractForm): boolean =>
  info.buyer.second !== null && form.kinds.some((kind) => kind.slots.some((slot) => slot.target === "client" && slot.second));

export function startReservation(info: ReservationInfo, form: ContractForm): ReservationNew {
  let people: NewContract = {
    draft: { kind: carrier(form) ?? form.kinds[0]!.kind, templateId: "", classic: form.defaults.classic, c5: form.defaults.c5, parties: {} },
    propertyLabel: null, viewing: [], info: {}, startContact: form.start.contact, startPerson: form.start.person ?? null,
  };
  const person = form.start.person;
  if (form.start.contact) people = applyContact(people, form, BUYER, form.start.contact, info.buyer.linkable);
  else if (person) people = { ...people, draft: { ...people.draft, parties: { client: { ...form.defaults.party, fullName: person.fullName, email: person.email, phone: person.phone } } } };
  return {
    values: info.defaults,
    templateId: info.templates[0]?.id ?? "",
    propertyId: info.start?.id ?? null,
    propertyLabel: info.start?.label ?? null,
    fill: info.start?.fill ?? {},
    secondLanguage: null,
    leadId: form.start.leadId ?? null,
    people,
    docChosen: {},
  };
}

const isValueKey = (values: ReservationValues, field: string): field is ValueKey => field in values;
export const valueOf = (state: ReservationNew, field: string): string => (isValueKey(state.values, field) ? state.values[field] ?? "" : "");

/** Amounts keep digits, a dot and a comma, as on the site; everything else is stored as typed. */
export function setValue(state: ReservationNew, field: ReservationFieldInfo, value: string): ReservationNew {
  if (!isValueKey(state.values, field.field)) return state;
  const clean = field.type === "amount" ? value.replace(/[^\d.,]/g, "") : value;
  return { ...state, values: { ...state.values, [field.field]: field.maxLength ? clean.slice(0, field.maxLength) : clean } };
}

/** A field the CRM shows only while another one has a given value. */
export const fieldShown = (state: ReservationNew, field: ReservationFieldInfo): boolean =>
  !field.shownWhen || field.shownWhen.values.includes(valueOf(state, field.shownWhen.field));

/** What a property filled in comes back from the CRM, with its own rule for what the agent had typed. */
export const withProperty = (state: ReservationNew, filled: { id: string; label: string; form: ReservationValues; fill: Record<string, string | undefined> }): ReservationNew =>
  ({ ...state, propertyId: filled.id, propertyLabel: filled.label, values: filled.form, fill: filled.fill });
export const withoutProperty = (state: ReservationNew): ReservationNew => ({ ...state, propertyId: null, propertyLabel: null });

/* ----- dates: typed as ZZ.LL.AAAA, kept as the CRM wants them ----- */

export const dateShown = (iso: string): string => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join(".") : "");
export const dateMask = (text: string): string => text.replace(/[^\d.]/g, "").slice(0, 10);
/** A whole, real day gives the CRM's form of it; anything else is „not chosen yet”. */
export function dateTyped(text: string): string {
  const parts = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text.trim());
  if (!parts) return "";
  const [day, month, year] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return "";
  return `${parts[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/* ----- the buyer's type of ID ----- */

/** What the field shows: the agent's choice, else what the CRM worked out (the ID read, the client's sheet, CI). */
export function docTypeShown(state: ReservationNew, form: ContractForm, key: PartyKey, answer: ReservationAnswer | null, info: ReservationInfo): string {
  return state.docChosen[key] ?? docType(partyOf(state.people, form, key).docType) ?? answer?.docTypes[key === BUYER ? 0 : 1]?.value ?? info.docType.options[0]?.value ?? "ci";
}
export function chooseDocType(state: ReservationNew, key: PartyKey, value: string): ReservationNew {
  const chosen = docType(value);
  return chosen ? { ...state, docChosen: { ...state.docChosen, [key]: chosen } } : state;
}
export function forgetDocType(state: ReservationNew, key: PartyKey): ReservationNew {
  const { [key]: _gone, ...docChosen } = state.docChosen;
  return { ...state, docChosen };
}

/* ----- what is sent ----- */

const sent = (state: ReservationNew, form: ContractForm, key: PartyKey): DraftParty => {
  const party = partyOf(state.people, form, key);
  const chosen = state.docChosen[key];
  return chosen ? { ...party, docType: chosen } : party;
};

/** The form as the CRM receives it, for the check, the preview and the creation alike. */
export function reservationDraft(state: ReservationNew, form: ContractForm): ReservationDraft {
  return {
    templateId: state.templateId,
    ...(state.propertyId ? { propertyId: state.propertyId } : {}),
    ...(state.leadId ? { leadId: state.leadId } : {}),
    ...(state.secondLanguage ? { secondLanguage: state.secondLanguage } : {}),
    form: state.values,
    buyer: sent(state, form, BUYER),
    ...(hasSecond(state.people, "client") ? { buyer2: sent(state, form, BUYER2) } : {}),
  };
}

/**
 * The same form sent again keeps its identifier, so a second tap or a retry after a dropped connection does not make
 * a second contract; a changed form is a new request.
 */
export function reservationRequest(last: { payload: string; id: string } | null, draft: ReservationDraft, newId: () => string): { payload: string; id: string } {
  const { requestId: _old, ...rest } = draft;
  const payload = JSON.stringify(rest);
  return last?.payload === payload ? last : { payload, id: newId() };
}

/* ----- what the CRM said about a field ----- */

/** The sentence beside a field: always for the ones the CRM marks so, the rest once the agent reached the last step. */
export function fieldProblem(answer: ReservationAnswer | null, field: string, attempted: boolean): string | null {
  const found = answer?.errors.find((error) => error.field === field && (attempted || error.always));
  return found?.message ?? null;
}
export const fieldNotices = (answer: ReservationAnswer | null, field: string): ReservationNotice[] => answer?.notices.filter((notice) => notice.field === field) ?? [];
export const noticeTone = (notice: ReservationNotice): "plain" | "warn" | "bad" => (notice.tone === "bad" ? "bad" : notice.tone === "warn" ? "warn" : "plain");

/* ----- steps ----- */

export const RESERVATION_FIRST = "Tipul contractului";
export const RESERVATION_LANGUAGE = "A doua limbă";
export const RESERVATION_LAST = "Verificarea finală";
export const reservationStepTitles = (info: ReservationInfo): string[] => [RESERVATION_FIRST, ...info.steps.map((step) => step.title), RESERVATION_LANGUAGE, RESERVATION_LAST];
export const reservationStepLabel = (titles: readonly string[], index: number) => `Pasul ${index + 1} din ${titles.length}`;

/** The step a field is on, so that a problem on the last step can take the agent to it. */
export function stepOfField(info: ReservationInfo, field: string): number | null {
  const found = info.steps.findIndex((step) => step.sections.some((section) => section.fields.some((item) => item.field === field)));
  return found < 0 ? null : found + 1;
}

/** What the last step shows before „Creează contractul”. ID numbers are never written out. */
export function reservationReview(state: ReservationNew, form: ContractForm, info: ReservationInfo, answer: ReservationAnswer | null, languageName: string): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [
    { label: "Tip", value: info.label },
    { label: "Șablon", value: info.templates.find((template) => template.id === state.templateId)?.name ?? "Niciun șablon" },
    { label: "Proprietate", value: state.propertyLabel ?? "Fără proprietate" },
  ];
  const person = (label: string, key: PartyKey) => {
    const party = partyOf(state.people, form, key);
    const stored = partyInfo(state.people, key).storedNote !== null;
    const id = party.cnp || party.idSeries || party.idNumber ? "act completat" : stored ? "act din fișa clientului" : "fără date de act";
    rows.push({ label, value: party.fullName.trim() ? `${party.fullName.trim()} · ${id}` : "Necompletat" });
  };
  person(info.buyer.label, BUYER);
  if (info.buyer.second && hasSecond(state.people, "client")) person(info.buyer.second.label, BUYER2);
  rows.push({ label: "Adresă", value: [state.values.address.trim(), state.values.apartment.trim() ? `ap. ${state.values.apartment.trim()}` : ""].filter(Boolean).join(", ") || "Necompletată" });
  rows.push({ label: "Preț", value: state.values.priceEur.trim() ? `${state.values.priceEur.trim()} EUR` : "Necompletat" });
  rows.push({ label: "Suma de rezervare", value: state.values.reservationEur.trim() ? [`${state.values.reservationEur.trim()} EUR`, answer?.rateLine].filter(Boolean).join(" · ") : "Necompletată" });
  rows.push({ label: "Data actului autentic", value: state.values.deedDate ? state.values.deedDate.split("-").reverse().join(".") : "Necompletată" });
  rows.push({ label: "A doua limbă", value: languageName });
  return rows;
}
