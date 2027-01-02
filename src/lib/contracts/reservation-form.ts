/**
 * RZ2B: formularul „Contract de rezervare” din „Document nou”. Modul pur, fără reguli scrise a doua oară: alegerile
 * trec prin `reservationInput`, textul previzualizării prin aceleași funcții ca la creare (`expandReservationTemplate`,
 * `reservationVars`, `contractTemplateVars`, `renderTemplate`), avertismentele prin `reservationWarnings`.
 */
import { commaDiacriticsDeep, printedCommission } from "./printed";
import {
  DEFAULT_VAT_RATE, RESERVATION_KIND, RESERVATION_MAX_DAYS, accountOf, expandReservationTemplate, reservationPrintedBank, printedDay, printedRate, printedRon, reservationDateRefusal,
  reservationInput, reservationPeople, reservationVars, reservationWarnings, ronFor, withReservationDocTypes,
  type BnrRate, type ReservationBank, type ReservationInput, type ReservationPrinted,
} from "./reservation";
import { contractTemplateVars } from "./template-vars";
import { isValidCnp, renderTemplate, type TemplateVars } from "./templates";
import { coPartyRefusal } from "./co-parties";

/* ------------------------------------------------------------------ */
/* Starea formularului                                                 */
/* ------------------------------------------------------------------ */

export type ReservationForm = {
  stage: "" | ReservationInput["stage"];
  completionDate: string;
  address: string; apartment: string; staircase: string; floor: string; rooms: string;
  landBook: ReservationInput["landBook"];
  landBookNumber: string; cadastralNumber: string; uat: string;
  parking: ReservationInput["parking"];
  parkingNumber: string;
  landShare: ReservationInput["landShare"];
  roadShare: ReservationInput["roadShare"];
  roadShareValue: string; roadCadastralNumber: string;
  priceEur: string;
  vat: "" | ReservationInput["vat"];
  vatRate: string;
  payment: "" | ReservationInput["payment"];
  creditEur: string;
  reservationEur: string;
  reservationMethod: "" | ReservationInput["reservationMethod"];
  /** RZ7: bifa „Nu trece contul bancar în contract”; `"yes"` = bifată. Contează numai la Transfer bancar. */
  omitBankAccount: "" | "yes";
  notary: ReservationInput["notary"];
  deedDate: string;
  buyerCommission: ReservationInput["buyerCommission"];
  locality: string;
};
export type ReservationField = keyof ReservationForm | "buyer";

/** Numai variantele notate implicit sunt alese dinainte; stadiul, TVA-ul, plata diferenței și metoda le alege agentul. */
export function emptyReservationForm(locality = ""): ReservationForm {
  return {
    stage: "", completionDate: "", address: "", apartment: "", staircase: "", floor: "", rooms: "",
    landBook: "no", landBookNumber: "", cadastralNumber: "", uat: "",
    parking: "none", parkingNumber: "",
    landShare: "later", roadShare: "later", roadShareValue: "", roadCadastralNumber: "",
    priceEur: "", vat: "", vatRate: String(DEFAULT_VAT_RATE), payment: "", creditEur: "",
    reservationEur: "", reservationMethod: "", omitBankAccount: "", notary: "seller", deedDate: "", buyerCommission: "none", locality,
  };
}

type Choice<K extends keyof ReservationForm> = { label: string; options: readonly { value: Exclude<ReservationForm[K], "">; label: string }[] };
/** Grupurile de opțiuni, cu textele din macheta aprobată. */
export const RESERVATION_CHOICES: { [K in "stage" | "landBook" | "parking" | "landShare" | "roadShare" | "vat" | "payment" | "reservationMethod" | "notary" | "buyerCommission"]: Choice<K> } = {
  stage: { label: "Stadiu", options: [{ value: "future", label: "În construcție" }, { value: "finished", label: "Finalizat și recepționat" }] },
  landBook: { label: "Carte funciară", options: [{ value: "no", label: "Nu se completează" }, { value: "yes", label: "Se completează" }] },
  parking: { label: "Parcare / boxă", options: [{ value: "included", label: "Inclusă în preț" }, { value: "excluded", label: "Neinclusă" }, { value: "none", label: "Nu este cazul" }] },
  landShare: { label: "Cota de teren", options: [{ value: "later", label: "Se stabilește la finalizarea lucrărilor cadastrale" }, { value: "proportional", label: "Calculată proporțional cu suprafața utilă" }] },
  roadShare: { label: "Cota din drumul de acces", options: [{ value: "later", label: "Se stabilește la finalizarea lucrărilor cadastrale" }, { value: "set", label: "Este deja stabilită" }] },
  vat: { label: "TVA", options: [{ value: "included", label: "Inclus în preț" }, { value: "excluded", label: "Neinclus, se adaugă" }, { value: "none", label: "Nu se aplică" }] },
  payment: { label: "Plata diferenței de preț", options: [{ value: "own", label: "Surse proprii" }, { value: "credit", label: "Credit bancar" }] },
  reservationMethod: { label: "Cum se plătește", options: [{ value: "cash", label: "Numerar" }, { value: "transfer", label: "Transfer bancar" }] },
  notary: { label: "Notarul este ales", options: [{ value: "seller", label: "De vânzător" }, { value: "both", label: "De ambele părți" }] },
  buyerCommission: { label: "Comision de la cumpărător", options: [{ value: "none", label: "Nu datorează comision" }, { value: "brokerage", label: "Conform contractului de intermediere" }] },
};

/** Secțiunile formularului, în ordinea machetei. */
export const RESERVATION_SECTIONS = {
  apartment: "Apartamentul", shares: "Cotele indivize (art. 2)", buyer: "Cumpărătorul", price: "Prețul (art. 4)",
  reservation: "Suma de rezervare (art. 5)", notary: "Semnarea la notar (art. 8 și 12)", agency: "Agenția (art. 10 și 11)",
} as const;

/** „100000”, „100.000”, „1500,50” sau „1500.50”; `null` când nu este un număr pozitiv. */
export function parseAmount(raw: string): number | null {
  const text = raw.replace(/\s/g, "");
  if (!text) return null;
  const normal = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(text) ? text.replace(/\./g, "").replace(",", ".") : text.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(normal)) return null;
  const value = Number(normal);
  return Number.isFinite(value) && value > 0 ? value : null;
}
const text = (value: string) => value.trim() || undefined;

/** Alegerile așa cum sunt acum, cu câmpurile ascunse lăsate deoparte; numerele lipsă rămân `undefined`. */
function candidate(form: ReservationForm) {
  return {
    stage: form.stage || undefined,
    completionDate: form.stage === "future" ? text(form.completionDate) : undefined,
    address: form.address.trim(), apartment: form.apartment.trim(),
    staircase: text(form.staircase), floor: text(form.floor), rooms: text(form.rooms),
    landBook: form.landBook,
    ...(form.landBook === "yes" ? { landBookNumber: text(form.landBookNumber), cadastralNumber: text(form.cadastralNumber), uat: text(form.uat) } : {}),
    parking: form.parking,
    parkingNumber: form.parking === "none" ? undefined : text(form.parkingNumber),
    landShare: form.landShare, roadShare: form.roadShare,
    ...(form.roadShare === "set" ? { roadShareValue: text(form.roadShareValue), roadCadastralNumber: text(form.roadCadastralNumber) } : {}),
    priceEur: parseAmount(form.priceEur) ?? undefined,
    vat: form.vat || undefined,
    vatRate: parseAmount(form.vatRate) ?? undefined,
    payment: form.payment || undefined,
    creditEur: form.payment === "credit" ? parseAmount(form.creditEur) ?? undefined : undefined,
    reservationEur: parseAmount(form.reservationEur) ?? undefined,
    reservationMethod: form.reservationMethod || undefined,
    // RZ7: bifa se salvează numai la transfer; la numerar nu are efect.
    ...(form.reservationMethod === "transfer" && form.omitBankAccount === "yes" ? { omitBankAccount: true } : {}),
    notary: form.notary,
    deedDate: form.deedDate || undefined,
    buyerCommission: form.buyerCommission,
    locality: form.locality.trim(),
  };
}

/* ------------------------------------------------------------------ */
/* Verificări                                                          */
/* ------------------------------------------------------------------ */

export const RESERVATION_DEED_DATE_MISSING = "Alege data stabilită pentru actul autentic.";
export const RESERVATION_DEED_DATE_PAST = "Data nu poate fi în trecut.";
const dayNumber = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);

/** Ce oprește „Creează contractul” din cauza datei actului; `null` = data este bună. Aceeași limită ca pe server. */
export function reservationDeedDateProblem(deedDate: string, today: string): string | null {
  if (!deedDate || Number.isNaN(dayNumber(deedDate))) return RESERVATION_DEED_DATE_MISSING;
  const days = dayNumber(deedDate) - dayNumber(today);
  if (days < 0) return RESERVATION_DEED_DATE_PAST;
  if (days > RESERVATION_MAX_DAYS) return `Sunt ${days} zile până la această dată. Rezervarea poate dura cel mult ${RESERVATION_MAX_DAYS} de zile.`;
  return reservationDateRefusal({ deedDate, contractDay: today, today });
}

const REQUIRED: { field: keyof ReservationForm; missing: (form: ReservationForm) => boolean; message: string }[] = [
  { field: "stage", missing: (form) => !form.stage, message: "Alege stadiul apartamentului." },
  { field: "completionDate", missing: (form) => form.stage === "future" && !form.completionDate, message: "Completează termenul de finalizare." },
  { field: "address", missing: (form) => form.address.trim().length < 3, message: "Completează adresa imobilului." },
  { field: "apartment", missing: (form) => !form.apartment.trim(), message: "Completează numărul apartamentului." },
  { field: "priceEur", missing: (form) => parseAmount(form.priceEur) === null, message: "Completează prețul, în EUR." },
  { field: "vat", missing: (form) => !form.vat, message: "Alege varianta de TVA." },
  { field: "vatRate", missing: (form) => (form.vat === "included" || form.vat === "excluded") && parseAmount(form.vatRate) === null, message: "Completează cota de TVA." },
  { field: "payment", missing: (form) => !form.payment, message: "Alege cum se plătește diferența de preț." },
  { field: "creditEur", missing: (form) => form.payment === "credit" && form.creditEur.trim() !== "" && parseAmount(form.creditEur) === null, message: "Valoarea creditului nu este un număr." },
  { field: "reservationEur", missing: (form) => parseAmount(form.reservationEur) === null, message: "Completează suma de rezervare, în EUR." },
  { field: "reservationMethod", missing: (form) => !form.reservationMethod, message: "Alege cum se plătește suma de rezervare." },
  { field: "locality", missing: (form) => form.locality.trim().length < 2, message: "Completează localitatea încheierii." },
];
const INVALID = "Valoarea nu este validă.";

export type ReservationCheck = { input: ReservationInput | null; errors: Partial<Record<ReservationField, string>> };

/** Alegerile validate de schema serverului sau, pentru fiecare câmp care lipsește, mesajul de arătat lângă el. */
export function checkReservationForm(form: ReservationForm, today: string): ReservationCheck {
  const errors: Partial<Record<ReservationField, string>> = {};
  for (const rule of REQUIRED) if (!errors[rule.field] && rule.missing(form)) errors[rule.field] = rule.message;
  const date = reservationDeedDateProblem(form.deedDate, today);
  if (date) errors.deedDate = date;
  const draft = candidate(form);
  const parsed = reservationInput.safeParse({ ...draft, vatRate: draft.vatRate ?? DEFAULT_VAT_RATE });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0] ?? "") as keyof ReservationForm;
      // Mesajele scrise în schemă sunt în română; cele ale bibliotecii nu se arată.
      if (field && !errors[field]) errors[field] = issue.code === "custom" ? issue.message : INVALID;
    }
  }
  return { input: parsed.success && Object.keys(errors).length === 0 ? parsed.data : null, errors };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Ce oprește crearea din cauza cumpărătorului (sau a celui de-al doilea); `null` = nimic. Aceeași regulă pe site și pe telefon. */
export function reservationBuyerProblem(buyers: readonly { role: string; fullName: string; email?: string | undefined; cnp?: string | undefined }[]): string | null {
  if (buyers.some((party) => party.fullName.trim().length < 3)) return "Completează numele cumpărătorului.";
  if (buyers.some((party) => party.email && !EMAIL.test(party.email))) return "Adresa de e-mail a cumpărătorului nu este validă.";
  const wrong = buyers.find((party) => party.cnp && !isValidCnp(party.cnp));
  return wrong ? `CNP-ul pentru ${wrong.fullName} nu este valid.` : coPartyRefusal(buyers);
}

/** Cele două avertismente care nu blochează, fiecare la câmpul lui: suma (5%) și metoda (numerar peste plafon). */
export function reservationFormWarnings(form: ReservationForm, rate: BnrRate | null): { amount: string | null; method: string | null } {
  const draft = candidate(form);
  const eur = draft.reservationEur;
  if (eur === undefined) return { amount: null, method: null };
  const share = draft.stage === "future" && draft.priceEur !== undefined && draft.vat !== undefined
    ? reservationWarnings({ stage: "future", priceEur: draft.priceEur, vat: draft.vat, vatRate: draft.vatRate ?? DEFAULT_VAT_RATE, reservationEur: eur, reservationMethod: "transfer" }, null)[0] ?? null
    : null;
  const cash = draft.reservationMethod === "cash" && rate
    ? reservationWarnings({ stage: "finished", priceEur: eur, vat: "none", vatRate: DEFAULT_VAT_RATE, reservationEur: eur, reservationMethod: "cash" }, ronFor(eur, rate.rate))[0] ?? null
    : null;
  return { amount: share, method: cash };
}

/** „8.024,10 lei, la cursul BNR 5,3494 din 01.01.2027. Cursul este preluat automat.” */
export function reservationRateLine(reservationEur: string, rate: BnrRate | null): string | null {
  const eur = parseAmount(reservationEur);
  if (eur === null || !rate) return null;
  return `${printedRon(ronFor(eur, rate.rate))} lei, la cursul BNR ${printedRate(rate.rate)} din ${printedDay(rate.day)}. Cursul este preluat automat.`;
}

/* ------------------------------------------------------------------ */
/* Completarea din proprietate                                         */
/* ------------------------------------------------------------------ */

export type ReservationProperty = {
  address?: string | null; city?: string | null; county?: string | null; floor?: number | string | null; floor_label?: string | null;
  rooms?: number | string | null; price?: number | string | null; currency?: string | null;
};
export type ReservationFill = Partial<Pick<ReservationForm, "address" | "floor" | "rooms" | "priceEur">>;

/**
 * Adresa, etajul, camerele și prețul (numai în EUR) din proprietatea aleasă. Un câmp se completează doar dacă este
 * gol sau are încă valoarea pusă de alegerea dinainte (`previous`): ce a scris agentul nu se suprascrie.
 */
export function fillReservationFromProperty(form: ReservationForm, property: ReservationProperty, previous: ReservationFill = {}): { form: ReservationForm; fill: ReservationFill } {
  const said = (value: unknown) => (value === null || value === undefined ? "" : String(value).trim());
  const wanted: ReservationFill = {
    address: [property.address, property.city, property.county].map(said).filter(Boolean).join(", "),
    floor: said(property.floor_label) || said(property.floor),
    rooms: said(property.rooms),
    priceEur: said(property.currency).toUpperCase() === "EUR" && Number(property.price) > 0 ? said(property.price) : "",
  };
  const next = { ...form };
  const fill: ReservationFill = {};
  for (const key of ["address", "floor", "rooms", "priceEur"] as const) {
    const value = wanted[key] ?? "";
    const free = form[key].trim() === "" || form[key] === previous[key];
    if (!free) continue;
    if (value) { next[key] = value; fill[key] = value; }
    else if (form[key] === previous[key] && previous[key]) next[key] = "";
  }
  // Nimic de schimbat: aceeași stare, ca o recitire a listei de proprietăți să nu redeseneze formularul.
  const same = (["address", "floor", "rooms", "priceEur"] as const).every((key) => next[key] === form[key]);
  return { form: same ? form : next, fill };
}

/* ------------------------------------------------------------------ */
/* Previzualizarea                                                     */
/* ------------------------------------------------------------------ */

export type ReservationPreviewParty = {
  role: string; fullName: string; email?: string; phone?: string; address?: string; cnp?: string; idSeries?: string; idNumber?: string;
  idIssuer?: string; idIssuedOn?: string; birthDate?: string; citizenship?: string; docType?: string;
};
export type ReservationPreviewInput = {
  templateBody: string;
  form: ReservationForm;
  rate: BnrRate | null;
  bank: ReservationBank | null;
  org: Record<string, unknown> | null;
  profile: { full_name?: string | null; phone?: string | null; email?: string | null } | null;
  /** Agentul și cumpărătorul (cumpărătorii), în ordinea trimisă la creare. */
  parties: ReservationPreviewParty[];
  property?: Record<string, unknown> | null;
};

/** Opțiunile care depind de o alegere nefăcută încă: în previzualizare apar ca linie. */
function unchosen(form: ReservationForm): string[] {
  return [
    ...(form.stage ? [] : ["rezervare.rand_stadiu", "rezervare.act_autentic"]),
    ...(form.vat ? [] : ["rezervare.tva"]),
    ...(form.payment ? [] : ["rezervare.sursa_plata"]),
    ...(form.reservationMethod ? [] : ["rezervare.plata_suma"]),
  ];
}

/**
 * Textul contractului pentru ce este completat acum, cu aceleași funcții ca la creare. Câmpurile goale și opțiunile
 * nealese apar ca linie; numărul contractului, pus de baza de date la creare, la fel.
 */
export function reservationPreviewText(input: ReservationPreviewInput): string {
  const clean = commaDiacriticsDeep({ form: input.form, parties: withReservationDocTypes(input.parties), org: input.org, profile: input.profile, property: input.property ?? null });
  const draft = candidate(clean.form);
  const eur = draft.reservationEur;
  const transfer = draft.reservationMethod === "transfer";
  const printed: ReservationPrinted = {
    ron: eur !== undefined && input.rate ? ronFor(eur, input.rate.rate) : 0, rate: input.rate?.rate ?? 0, rateDay: input.rate?.day ?? "",
    ...reservationPrintedBank({ reservationMethod: transfer ? "transfer" : "cash", omitBankAccount: draft.omitBankAccount }, input.bank),
  };
  // Pentru randare, alegerile nefăcute primesc o variantă oarecare; fragmentele lor sunt înlocuite cu linie mai jos.
  const choices = {
    ...draft, stage: draft.stage ?? "finished", vat: draft.vat ?? "none", payment: draft.payment ?? "own",
    reservationMethod: draft.reservationMethod ?? "cash", vatRate: draft.vatRate ?? DEFAULT_VAT_RATE, deedDate: draft.deedDate ?? "",
  } as ReservationInput;
  const client = clean.parties.find((party) => party.role !== "agent") ?? clean.parties[0] ?? { role: "client", fullName: "" };
  const body = expandReservationTemplate(input.templateBody, choices, reservationPeople(clean.org as { email?: string | null; phone?: string | null } | null, clean.parties), accountOf(printed), unchosen(clean.form));
  const property = clean.property as { price?: number | null; commission?: string | null } | null;
  const vars: TemplateVars = {
    ...contractTemplateVars({
      kind: RESERVATION_KIND, org: clean.org as never, profile: clean.profile, property: clean.property as never, client, parties: clean.parties,
      price: draft.priceEur ?? property?.price ?? null, currency: "EUR", commission: printedCommission(property?.commission) || null, viewingProperties: [],
      propertyPlace: !/\{\{\s*proprietate\.(localitate|judet)\s*\}\}/i.test(input.templateBody),
    }),
    ...reservationVars(choices, printed, { representativeTitle: (clean.org?.["legal_representative_title"] as string | null | undefined) ?? null }),
    // Valorile care încă lipsesc rămân linie, nu „NaN” sau zero.
    ...(draft.priceEur === undefined ? { "rezervare.pret": undefined, "rezervare.pret_total": undefined } : {}),
    ...(eur === undefined ? { "rezervare.suma": undefined } : {}),
    ...(eur === undefined || !input.rate ? { "rezervare.lei": undefined, "rezervare.curs": undefined, "rezervare.data_curs": undefined } : {}),
    ...(draft.deedDate ? {} : { "rezervare.data_act": undefined }),
  };
  return renderTemplate(body, vars).replace(/\{\{\s*contract\.[a-z_]+\s*\}\}/gi, "__________");
}

/** Rândurile previzualizării care nu existau în textul dinainte: cele de evidențiat după o modificare. */
export function changedLines(before: readonly string[], after: readonly string[]): number[] {
  const left = new Map<string, number>();
  for (const line of before) left.set(line, (left.get(line) ?? 0) + 1);
  const out: number[] = [];
  after.forEach((line, index) => {
    const count = left.get(line) ?? 0;
    if (count > 0) left.set(line, count - 1);
    else if (line.trim() !== "") out.push(index);
  });
  return out;
}
