/**
 * RZ2A: contractul de rezervare. Modul pur, folosit de server și (din RZ2B) de formular:
 * alegerile validate, textul fiecărei variante, valorile tipărite, cursul BNR, avertismentele
 * și reîmprospătarea fragmentelor scrise de aplicație cât contractul este ciornă.
 * Tipul nu face parte din `CONTRACT_KINDS` (lista formularului de pe telefon, a lui Habi și a traducerilor fixe):
 * din RZ2B fereastra „Document nou” de pe site îl adaugă ea, cu formularul din `reservation-form.ts`.
 */
import { z } from "zod";
import { formatIban } from "@/lib/iban";
import { partyInput } from "./create-input";
import { SCAN_DOC_TYPES, type ScanDocType } from "./id/scan";
import { CONTRACT_LANGUAGE_CODES } from "./languages";
import { roAmount, roDate } from "./printed";
import { partyRoleLabels, renderTemplate, type TemplateVars } from "./templates";

export const RESERVATION_KIND = "reservation" as const;
export const RESERVATION_KIND_LABEL = "Contract de rezervare";
export const isReservation = (kind: string | null | undefined) => kind === RESERVATION_KIND;

export const RESERVATION_MAX_DAYS = 60;
/** Plafonul zilnic de încasare în numerar de la o persoană fizică, în lei. */
export const CASH_LIMIT_RON = 10_000;
export const FUTURE_HOME_MAX_SHARE = 0.05;
export const DEFAULT_VAT_RATE = 21;
export const IBAN_BLANK = "________________________";

export const BNR_RATE_UNAVAILABLE = "Cursul BNR nu este disponibil acum. Încearcă din nou în câteva minute.";
export const RESERVATION_TOO_LONG = "Rezervarea poate dura cel mult 60 de zile.";
export const RESERVATION_PARTIES_MISSING = "Contractul de rezervare necesită agentul și cumpărătorul.";
export const RESERVATION_RATE_EDITED = "Suma în lei și cursul au fost modificate de mână în text, de aceea nu se mai actualizează automat. Verifică-le înainte de semnare.";
export const RESERVATION_PAYMENT_EDITED = "Contul bancar a fost modificat de mână în text, de aceea nu se mai actualizează automat. Verifică-l înainte de semnare.";

/** Blocul de semnături și eticheta cumpărătorului în ecrane. */
export const RESERVATION_SIGNATURE_TITLES = { agent: "Vânzător (prin reprezentant)", client: "Cumpărător (în nume propriu)" } as const;
export const RESERVATION_ROLE_LABELS: Record<string, string> = { client: "Cumpărător" };
export const reservationRoleLabel = (kind: string, role: string, fallback: string) =>
  isReservation(kind) ? RESERVATION_ROLE_LABELS[role] ?? fallback : fallback;
/** Numele rolului unei părți în ecrane, pentru orice tip: „Cumpărător” la rezervare, „Client” la celelalte. */
export const contractPartyRoleLabel = (kind: string, role: string) => reservationRoleLabel(kind, role, partyRoleLabels[role] ?? role);

/**
 * RZ7: la plata prin transfer, contul bancar este opțional. Fără IBAN (sau cu bifa „Nu trece contul bancar în
 * contract”) art. 5 spune numai „prin transfer bancar în contul agenției”; nimic nu mai este oprit.
 * Atenționarea, aceeași în formular și pe fișa unei ciorne, apare cât IBAN-ul lipsește și bifa nu este pusă.
 */
export const RESERVATION_IBAN_NOTICE = "IBAN-ul agenției nu este setat, deci nu apare în contract. Îl poți completa în Setări → Agenție sau poți continua fără el.";
export const RESERVATION_IBAN_ADMIN_ACTION = "Deschide Setări agenție";
export const RESERVATION_IBAN_AGENT_HINT = "Cere administratorului să îl completeze.";
export const RESERVATION_OMIT_BANK_LABEL = "Nu trece contul bancar în contract";
/** RZ2B: a doua persoană a cumpărătorului, cu numele rolului de la acest tip. */
export const RESERVATION_SECOND_BUYER = { role: "client", add: "Adaugă al doilea cumpărător", title: "Al doilea cumpărător", label: "Al doilea cumpărător", linkable: true } as const;

/* ------------------------------------------------------------------ */
/* Alegerile                                                           */
/* ------------------------------------------------------------------ */

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), "Dată invalidă.");
const short = (max: number) => z.string().trim().max(max).optional();
const money = z.number().positive().max(1_000_000_000);

export const reservationInput = z.object({
  stage: z.enum(["future", "finished"]),
  /** Termenul de finalizare; numai la locuința viitoare. */
  completionDate: isoDay.optional(),
  address: z.string().trim().min(3).max(300),
  apartment: z.string().trim().min(1).max(20),
  staircase: short(20), floor: short(20), rooms: short(20),
  landBook: z.enum(["no", "yes"]).default("no"),
  landBookNumber: short(60), cadastralNumber: short(60), uat: short(120),
  parking: z.enum(["included", "excluded", "none"]).default("none"),
  parkingNumber: short(20),
  landShare: z.enum(["later", "proportional"]),
  roadShare: z.enum(["later", "set"]),
  roadShareValue: short(60), roadCadastralNumber: short(60),
  priceEur: money,
  vat: z.enum(["included", "excluded", "none"]),
  vatRate: z.number().positive().max(100).default(DEFAULT_VAT_RATE),
  payment: z.enum(["own", "credit"]),
  creditEur: money.optional(),
  reservationEur: money,
  reservationMethod: z.enum(["cash", "transfer"]),
  /** RZ7: „Nu trece contul bancar în contract”. Lipsa valorii (contracte vechi, telefoane instalate) = nebifat. */
  omitBankAccount: z.boolean().optional(),
  notary: z.enum(["seller", "both"]).default("seller"),
  deedDate: isoDay,
  buyerCommission: z.enum(["none", "brokerage"]).default("none"),
  locality: z.string().trim().min(2).max(120),
}).superRefine((value, ctx) => {
  const need = (ok: unknown, path: string, message: string) => { if (!ok) ctx.addIssue({ code: "custom", path: [path], message }); };
  need(value.stage !== "future" || value.completionDate, "completionDate", "Completează termenul de finalizare.");
  if (value.landBook === "yes") {
    need(value.landBookNumber, "landBookNumber", "Completează numărul cărții funciare.");
    need(value.cadastralNumber, "cadastralNumber", "Completează numărul cadastral.");
    need(value.uat, "uat", "Completează UAT-ul.");
  }
  if (value.roadShare === "set") {
    need(value.roadShareValue, "roadShareValue", "Completează cota din drumul de acces.");
    need(value.roadCadastralNumber, "roadCadastralNumber", "Completează numărul cadastral al drumului de acces.");
  }
  need(value.reservationEur <= value.priceEur, "reservationEur", "Suma de rezervare nu poate depăși prețul.");
});
export type ReservationInput = z.infer<typeof reservationInput>;

const uuid = z.string().uuid();
/** Cererea de creare: părțile ca la celelalte tipuri (agentul și cumpărătorul), plus alegerile rezervării. */
export const createReservationInput = z.object({
  templateId: uuid,
  propertyId: uuid.optional(),
  contactId: uuid.optional(),
  leadId: uuid.optional(),
  parties: z.array(partyInput).min(2).max(3),
  secondLanguage: z.enum(CONTRACT_LANGUAGE_CODES).optional(),
  requestId: uuid.optional(),
  reservation: reservationInput,
});
export type CreateReservationInput = z.infer<typeof createReservationInput>;


/* ------------------------------------------------------------------ */
/* Date, sume, curs                                                    */
/* ------------------------------------------------------------------ */

/** „2027-01-16”, ziua de pe ora României. */
export function roIsoDay(date: Date = new Date()): string {
  const [day = "", month = "", year = ""] = roDate(date).split(".");
  return `${year}-${month}-${day}`;
}
/** „2027-01-16” → „16.01.2027”. */
export const printedDay = (iso: string) => { const [year = "", month = "", day = ""] = iso.split("-"); return `${day}.${month}.${year}`; };
const printedToIso = (printed: string) => { const [day = "", month = "", year = ""] = printed.split("."); return `${year}-${month}-${day}`; };
const dayNumber = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);

/** Data actului autentic: nu în trecut și cel mult la 60 de zile de la data contractului. `null` = în regulă. */
export function reservationDateRefusal(input: { deedDate: string; contractDay: string; today: string }): string | null {
  const deed = dayNumber(input.deedDate);
  if (Number.isNaN(deed)) return RESERVATION_TOO_LONG;
  return deed < dayNumber(input.today) || deed - dayNumber(input.contractDay) > RESERVATION_MAX_DAYS ? RESERVATION_TOO_LONG : null;
}

export type BnrRate = { day: string; rate: number };
/** Ultimul curs BNR cel mult din ziua dată. Rândurile cu altă sursă (BCE) nu se folosesc niciodată aici. */
export function pickBnrRate(rows: readonly { day: string; eur_ron: number | string; source: string }[], today: string): BnrRate | null {
  const found = rows.filter((row) => row.source === "BNR" && row.day <= today && Number(row.eur_ron) > 0).sort((a, b) => (a.day < b.day ? 1 : -1))[0];
  return found ? { day: found.day, rate: Number(found.eur_ron) } : null;
}

/** Echivalentul în lei, rotunjit la ban: 1.500 EUR la 5,3494 = 8.024,10 lei. */
export const ronFor = (eur: number, rate: number) => Math.round(Math.round(eur * 100) * Math.round(rate * 10_000) / 10_000) / 100;
/** Leii se tipăresc mereu cu doi bani: „8.024,10”. */
export function printedRon(value: number): string {
  const [whole = "0", cents = "00"] = value.toFixed(2).split(".");
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${cents}`;
}
export const printedRate = (rate: number) => rate.toFixed(4).replace(".", ",");
const printedNumber = (value: number) => String(value).replace(".", ",");
const netPrice = (input: Pick<ReservationInput, "priceEur" | "vat" | "vatRate">) =>
  input.vat === "included" ? input.priceEur / (1 + input.vatRate / 100) : input.priceEur;

/**
 * Avertismentele care nu blochează și nu apar în document. `ron` lipsește cât nu există curs;
 * atunci avertismentul de numerar nu se poate calcula.
 */
export function reservationWarnings(input: Pick<ReservationInput, "stage" | "priceEur" | "vat" | "vatRate" | "reservationEur" | "reservationMethod">, ron: number | null): string[] {
  const out: string[] = [];
  const max = Math.round(netPrice(input) * FUTURE_HOME_MAX_SHARE * 100) / 100;
  if (input.stage === "future" && input.reservationEur > max) {
    out.push(`Suma depășește 5% din prețul fără TVA (maximum ${roAmount(max)} EUR). La locuințele în construcție, rezervarea ar fi nulă.`);
  }
  if (input.reservationMethod === "cash" && ron !== null && ron > CASH_LIMIT_RON) {
    out.push(`Suma trece de plafon. O firmă poate încasa cel mult ${roAmount(CASH_LIMIT_RON)} lei pe zi în numerar de la o persoană fizică.`);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Textul: opțiuni și valori                                           */
/* ------------------------------------------------------------------ */

/** Ce este tipărit acum în fragmentele scrise de aplicație. */
export type ReservationPrinted = { ron: number; rate: number; rateDay: string; iban: string | null; bankName: string | null };
export type ReservationBank = { iban: string | null; bankName: string | null };

const RATE_FRAGMENT = "echivalentul a {{rezervare.lei}} lei la cursul BNR de {{rezervare.curs}} lei/EUR din {{rezervare.data_curs}}";
const CASH_FRAGMENT = "în numerar, în limita plafonului legal";
/** RZ7: textul fără cont, exact. */
export const TRANSFER_PLAIN = "prin transfer bancar în contul agenției";
const TRANSFER_FRAGMENT = `${TRANSFER_PLAIN}, IBAN {{rezervare.iban}}`;
const BANK_FRAGMENT = ", deschis la {{rezervare.banca}}";
/** Ce intră în text din contul bancar: IBAN-ul și, numai împreună cu el, banca. */
export type ReservationAccount = { iban: boolean; bank: boolean };
/** Bifa contează numai la transfer; la numerar nu are efect. */
export const omitsBankAccount = (input: { reservationMethod?: string | undefined; omitBankAccount?: boolean | undefined }) =>
  input.reservationMethod === "transfer" && input.omitBankAccount === true;
/** Contul care se tipărește: niciunul la numerar, cu bifa pusă sau fără IBAN; banca numai lângă IBAN. */
export function reservationPrintedBank(input: { reservationMethod?: string | undefined; omitBankAccount?: boolean | undefined }, bank: ReservationBank | null | undefined): ReservationBank {
  if (input.reservationMethod !== "transfer" || omitsBankAccount(input) || !filled(bank?.iban)) return { iban: null, bankName: null };
  return { iban: bank.iban.trim(), bankName: filled(bank.bankName) ? bank.bankName.trim() : null };
}
export const accountOf = (printed: Pick<ReservationPrinted, "iban" | "bankName">): ReservationAccount =>
  ({ iban: filled(printed.iban), bank: filled(printed.iban) && filled(printed.bankName) });
const filled = (value: string | null | undefined): value is string => typeof value === "string" && value.trim() !== "";

function printedVars(printed: ReservationPrinted): TemplateVars {
  return {
    "rezervare.lei": printedRon(printed.ron), "rezervare.curs": printedRate(printed.rate), "rezervare.data_curs": printedDay(printed.rateDay),
    "rezervare.iban": filled(printed.iban) ? formatIban(printed.iban) : IBAN_BLANK, "rezervare.banca": printed.bankName,
  };
}
const paymentTemplate = (method: ReservationInput["reservationMethod"], account: ReservationAccount) =>
  method === "cash" ? CASH_FRAGMENT : account.iban ? `${TRANSFER_FRAGMENT}${account.bank ? BANK_FRAGMENT : ""}` : TRANSFER_PLAIN;

/** „echivalentul a 8.024,10 lei la cursul BNR de 5,3494 lei/EUR din 01.01.2027” */
export const rateFragment = (printed: ReservationPrinted) => renderTemplate(RATE_FRAGMENT, printedVars(printed));
/** „în numerar, în limita plafonului legal”, „prin transfer bancar în contul agenției” sau, cu IBAN, „…, IBAN …, deschis la …”. */
export const paymentFragment = (method: ReservationInput["reservationMethod"], printed: ReservationPrinted) =>
  renderTemplate(paymentTemplate(method, accountOf(printed)), printedVars(printed));
/** Fragmentul cu cont, și când IBAN-ul lipsește (linie): așa arătau ciornele dinainte de RZ7 și varianta de rezervă a traducerii. */
const accountFragment = (printed: ReservationPrinted) =>
  renderTemplate(paymentTemplate("transfer", { iban: true, bank: filled(printed.bankName) }), printedVars(printed));

export type ReservationPeople = {
  agencyEmail: boolean; agencyPhone: boolean; buyerEmail: boolean; buyerPhone: boolean;
  /** A doua persoană a cumpărătorului, dacă există. */
  buyer2: { email: boolean; phone: boolean } | null;
};

/** RZ2C: tipul actului cumpărătorului. Variantele sunt cele acceptate de server (`docType`); implicit, cartea de identitate. */
export type ReservationDocType = ScanDocType;
export const RESERVATION_DOC_TYPES = SCAN_DOC_TYPES;
export const RESERVATION_DEFAULT_DOC_TYPE: ReservationDocType = "ci";
const docTypeOf = (value: string | null | undefined): ReservationDocType | undefined =>
  RESERVATION_DOC_TYPES.find((type) => type === value);
/** Alegerea agentului câștigă; apoi actul scanat, apoi cel salvat pe fișa clientului, apoi cartea de identitate. */
export function reservationBuyerDocType(
  chosen: string | null | undefined, scanned: string | null | undefined, stored: string | null | undefined,
): ReservationDocType {
  return docTypeOf(chosen) ?? docTypeOf(scanned) ?? docTypeOf(stored) ?? RESERVATION_DEFAULT_DOC_TYPE;
}
/** Nicio cale nu lasă „identificat(ă) cu ____”: cumpărătorul fără tip de act primește cartea de identitate. */
export function withReservationDocTypes<P extends { role: string; docType?: string | null | undefined }>(parties: readonly P[]): P[] {
  return parties.map((party) => (party.role === "agent" || docTypeOf(party.docType) ? party : { ...party, docType: RESERVATION_DEFAULT_DOC_TYPE }));
}

const present = (value: string | null | undefined) => typeof value === "string" && value.trim() !== "";
/** Ce date de contact există, deci ce se tipărește la art. 1 și la art. 13: aceeași regulă la creare și în previzualizare. */
export function reservationPeople(
  org: { email?: string | null | undefined; phone?: string | null | undefined } | null | undefined,
  parties: readonly { role: string; email?: string | null | undefined; phone?: string | null | undefined }[],
): ReservationPeople {
  const buyers = parties.filter((party) => party.role === "client");
  return {
    agencyEmail: present(org?.email), agencyPhone: present(org?.phone), buyerEmail: present(buyers[0]?.email), buyerPhone: present(buyers[0]?.phone),
    buyer2: buyers[1] ? { email: present(buyers[1].email), phone: present(buyers[1].phone) } : null,
  };
}

const contact = (prefix: string, email: boolean, phone: boolean) => `${email ? `, e-mail {{${prefix}.email}}` : ""}${phone ? `, telefon {{${prefix}.telefon}}` : ""}`;

/** Textul fiecărei opțiuni, cu valorile ei ca variabile; `""` = nimic de tipărit (rândul gol dispare). */
function optionFragments(input: ReservationInput, people: ReservationPeople, account: ReservationAccount): Record<string, string> {
  const credit = input.payment === "credit";
  const parkingNumber = filled(input.parkingNumber) ? " nr. {{rezervare.parcare_nr}}" : "";
  return {
    "rezervare.agentie_contact": contact("agentie", people.agencyEmail, people.agencyPhone),
    "rezervare.cumparator_contact": contact("client", people.buyerEmail, people.buyerPhone),
    "rezervare.cumparator2_contact": people.buyer2 ? contact("client2", people.buyer2.email, people.buyer2.phone) : "",
    "rezervare.agentie_contact_gdpr": people.agencyEmail && people.agencyPhone ? "e-mail {{agentie.email}} sau telefon {{agentie.telefon}}"
      : people.agencyEmail ? "e-mail {{agentie.email}}" : people.agencyPhone ? "telefon {{agentie.telefon}}" : "{{agentie.email}}",
    "rezervare.rand_apartament": `apartament nr. {{rezervare.apartament}}${filled(input.staircase) ? ", scara {{rezervare.scara}}" : ""}${filled(input.floor) ? ", etaj {{rezervare.etaj}}" : ""}${filled(input.rooms) ? ", compus din {{rezervare.camere}} camere" : ""};`,
    "rezervare.rand_carte_funciara": input.landBook === "yes" ? "carte funciară nr. {{rezervare.cf}}, nr. cadastral {{rezervare.cadastral}}, UAT {{rezervare.uat}};" : "",
    "rezervare.rand_parcare": input.parking === "included" ? `loc de parcare/boxă${parkingNumber}, inclus în preț;`
      : input.parking === "excluded" ? `loc de parcare/boxă${parkingNumber}, neinclus în preț;` : "",
    "rezervare.rand_stadiu": input.stage === "future" ? "locuință viitoare (în construcție), cu termen de finalizare {{rezervare.termen_finalizare}}." : "locuință finalizată și recepționată.",
    "rezervare.cota_teren": input.landShare === "later" ? "ce urmează a fi stabilită la finalizarea lucrărilor cadastrale"
      : "calculată proporțional cu suprafața utilă a apartamentului raportată la suprafața utilă totală a unităților din imobil",
    "rezervare.cota_drum": input.roadShare === "later" ? "ce urmează a fi stabilită la finalizarea lucrărilor cadastrale"
      : "de {{rezervare.cota_drum_valoare}}, aferentă numărului cadastral {{rezervare.cadastral_drum}}",
    "rezervare.tva": input.vat === "included" ? ", TVA {{rezervare.tva_cota}}% inclus în preț"
      : input.vat === "excluded" ? " fără TVA, la care se adaugă TVA {{rezervare.tva_cota}}%, prețul total cu TVA fiind de {{rezervare.pret_total}} EURO"
        : ", tranzacție pentru care nu se aplică TVA",
    "rezervare.sursa_plata": !credit ? "surse proprii" : input.creditEur ? "credit bancar în valoare de {{rezervare.credit}} EURO" : "credit bancar",
    "rezervare.echivalent_lei": RATE_FRAGMENT,
    "rezervare.plata_suma": paymentTemplate(input.reservationMethod, account),
    "rezervare.notariat": input.notary === "seller" ? "de către vânzător" : "de ambele părți, de comun acord",
    "rezervare.act_autentic": input.stage === "future"
      ? "antecontractul (promisiunea bilaterală) de vânzare-cumpărare, după deschiderea cărții funciare individuale a apartamentului și notarea autorizației de construire"
      : "contractul de vânzare-cumpărare",
    "rezervare.clauza_credit": credit
      ? "d) În cazul în care nu poate fi obținută finanțarea necesară achitării integrale a prețului, iar cumpărătorul dovedește acest lucru printr-un refuz scris al băncii, comunicat vânzătorului până la data expirării contractului de rezervare, prevăzută la art. 12, prezentul înscris rămâne fără efect, iar vânzătorul va fi îndreptățit să înstrăineze imobilul către orice terță persoană, fiind totodată obligat la restituirea integrală către cumpărător/cumpărătoare a sumei de rezervare, în cel mult 30 de zile;"
      : "",
    "rezervare.litera_finala": credit ? "e" : "d",
    "rezervare.comision_cumparator": input.buyerCommission === "none" ? "Cumpărătorul nu datorează comision intermediarului."
      : "Comisionul datorat de cumpărător este cel prevăzut în contractul de intermediere încheiat separat.",
  };
}
/** Variabilele de tip opțiune, pentru editorul de șabloane (RZ2B). */
export const RESERVATION_OPTION_VARIABLES = [
  "rezervare.agentie_contact", "rezervare.cumparator_contact", "rezervare.agentie_contact_gdpr", "rezervare.rand_apartament", "rezervare.rand_carte_funciara",
  "rezervare.rand_parcare", "rezervare.rand_stadiu", "rezervare.cota_teren", "rezervare.cota_drum", "rezervare.tva", "rezervare.sursa_plata", "rezervare.echivalent_lei",
  "rezervare.plata_suma", "rezervare.notariat", "rezervare.act_autentic", "rezervare.clauza_credit", "rezervare.litera_finala", "rezervare.comision_cumparator",
] as const;

/** Linia tipărită în locul unei opțiuni nealese încă în formular (numai în previzualizare). */
export const RESERVATION_OPTION_BLANK = "__________";

/** RZ2B: variabilele acestui tip, cu numele lor, pentru editorul de șabloane din Setări. */
export const RESERVATION_OPTIONS_NOTE = "Variabilele „Rezervare · opțiune” tipăresc numai varianta aleasă în formular, cu valorile ei. Dacă varianta aleasă nu are text, rândul pe care stă variabila dispare cu totul. Păstrează-le pe rândurile lor.";
export const RESERVATION_TEMPLATE_VARIABLES: { group: string; items: { key: string; label: string }[] }[] = [
  {
    group: "Rezervare · opțiune",
    items: [
      { key: "rezervare.rand_apartament", label: "Rândul apartamentului (nr., scară, etaj, camere)" },
      { key: "rezervare.rand_carte_funciara", label: "Rândul cărții funciare (numai dacă se completează)" },
      { key: "rezervare.rand_parcare", label: "Rândul parcării / boxei (inclusă sau neinclusă)" },
      { key: "rezervare.rand_stadiu", label: "Rândul stadiului (în construcție sau finalizat)" },
      { key: "rezervare.cota_teren", label: "Cota de teren" },
      { key: "rezervare.cota_drum", label: "Cota din drumul de acces" },
      { key: "rezervare.tva", label: "TVA (inclus, neinclus sau nu se aplică)" },
      { key: "rezervare.sursa_plata", label: "Plata diferenței (surse proprii sau credit)" },
      { key: "rezervare.echivalent_lei", label: "Echivalentul în lei la cursul BNR" },
      { key: "rezervare.plata_suma", label: "Cum se plătește suma (numerar sau transfer, cu IBAN)" },
      { key: "rezervare.notariat", label: "Cine alege notarul" },
      { key: "rezervare.act_autentic", label: "Actul autentic (antecontract sau contract)" },
      { key: "rezervare.clauza_credit", label: "Clauza de credit (numai la credit bancar)" },
      { key: "rezervare.litera_finala", label: "Litera ultimei clauze de la art. 9" },
      { key: "rezervare.comision_cumparator", label: "Comisionul cumpărătorului" },
      { key: "rezervare.agentie_contact", label: "E-mailul și telefonul agenției, dacă există" },
      { key: "rezervare.cumparator_contact", label: "E-mailul și telefonul cumpărătorului, dacă există" },
      { key: "rezervare.agentie_contact_gdpr", label: "Contactul agenției din informarea GDPR" },
    ],
  },
  {
    group: "Rezervare · valoare",
    items: [
      { key: "rezervare.adresa", label: "Adresa imobilului" },
      { key: "rezervare.apartament", label: "Apartament nr." },
      { key: "rezervare.scara", label: "Scara" },
      { key: "rezervare.etaj", label: "Etaj" },
      { key: "rezervare.camere", label: "Camere" },
      { key: "rezervare.cf", label: "Carte funciară nr." },
      { key: "rezervare.cadastral", label: "Nr. cadastral" },
      { key: "rezervare.uat", label: "UAT" },
      { key: "rezervare.parcare_nr", label: "Numărul locului de parcare / boxei" },
      { key: "rezervare.termen_finalizare", label: "Termen de finalizare" },
      { key: "rezervare.cota_drum_valoare", label: "Cota din drum" },
      { key: "rezervare.cadastral_drum", label: "Nr. cadastral drum" },
      { key: "rezervare.pret", label: "Preț (EUR)" },
      { key: "rezervare.tva_cota", label: "Cota TVA" },
      { key: "rezervare.pret_total", label: "Preț total cu TVA" },
      { key: "rezervare.credit", label: "Valoarea creditului" },
      { key: "rezervare.suma", label: "Suma de rezervare (EUR)" },
      { key: "rezervare.lei", label: "Suma în lei" },
      { key: "rezervare.curs", label: "Cursul BNR" },
      { key: "rezervare.data_curs", label: "Data cursului BNR" },
      { key: "rezervare.iban", label: "IBAN-ul agenției" },
      { key: "rezervare.banca", label: "Banca agenției" },
      { key: "rezervare.data_act", label: "Data stabilită pentru actul autentic" },
      { key: "rezervare.localitate", label: "Localitatea încheierii" },
      { key: "contract.serie_numar_scurt", label: "Seria și numărul contractului" },
      { key: "agentie.functie", label: "Funcția reprezentantului agenției" },
    ],
  },
];

const OPTION = /\{\{\s*(rezervare\.[a-z0-9_]+)\s*\}\}/gi;
const QUALITY = /,\s+[iî]n calitate de\s/i;
const BUYER_QUALITY = /^(,\s+[iî]n calitate de\s+cumpărător)(?![\p{L}\p{N}])/u;
const LIST_MARK = /^\s*(?:[-–•]\s*)?(?:[a-z]\)\s*)?$/i;

/**
 * Șablonul (al Habitoo sau copia agenției) cu opțiunile înlocuite de varianta aleasă. Rămâne un șablon obișnuit,
 * cu valorile ca variabile, deci trece prin aceeași randare și aceeași traducere ca celelalte tipuri.
 * Rândul care conținea o opțiune și a rămas gol dispare; a doua persoană a cumpărătorului intră pe rândul primei,
 * cu aceleași date, fără nicio clauză adăugată; rândul se încheie atunci cu „în calitate de cumpărători,” (RZ4). `blank` (numai previzualizarea formularului): opțiunile tipărite ca linie.
 */
export function expandReservationTemplate(body: string, input: ReservationInput, people: ReservationPeople, account: ReservationAccount, blank: readonly string[] = []): string {
  const fragments = optionFragments(input, people, account);
  // RZ2B: în previzualizarea formularului, opțiunile nealese încă apar ca linie. La creare lista este goală.
  for (const name of blank) fragments[name] = RESERVATION_OPTION_BLANK;
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  if (people.buyer2) {
    const index = lines.findIndex((line) => /\{\{\s*client\.nume\s*\}\}/i.test(line));
    if (index >= 0) {
      const line = lines[index]!;
      const cut = line.search(QUALITY);
      const head = cut >= 0 ? line.slice(0, cut) : line.replace(/[,;.\s]+$/, "");
      const second = head.replace(/^\s*[a-z]\)\s+/i, "").replace(/\{\{\s*client\./gi, "{{client2.").replace(/\{\{\s*rezervare\.cumparator_contact\s*\}\}/gi, "{{rezervare.cumparator2_contact}}");
      // RZ4: cu doi cumpărători, calitatea de pe acest rând trece la plural. Numai cuvântul scris exact așa, imediat după
      // „în calitate de”; un rând editat de agenție, fără el, rămâne cum este, iar restul textului nu se atinge.
      const tail = line.slice(head.length).replace(BUYER_QUALITY, "$1i");
      lines[index] = `${head}, și ${second}${tail}`;
    }
  }
  const out: string[] = [];
  for (const line of lines) {
    let touched = false;
    const next = line.replace(OPTION, (all, name: string) => {
      const fragment = fragments[name.toLowerCase()];
      if (fragment === undefined) return all;
      touched = true;
      return fragment;
    });
    if (touched && LIST_MARK.test(next)) continue;
    out.push(next);
  }
  return out.join("\n");
}

/** Valorile contractului de rezervare, adăugate peste variabilele comune ale șabloanelor. */
export function reservationVars(input: ReservationInput, printed: ReservationPrinted, agency: { representativeTitle?: string | null | undefined }): TemplateVars {
  return {
    "contract.serie_numar_scurt": "{{contract.serie_numar_scurt}}",
    "agentie.functie": agency.representativeTitle,
    "rezervare.adresa": input.address, "rezervare.apartament": input.apartment, "rezervare.scara": input.staircase, "rezervare.etaj": input.floor,
    "rezervare.camere": input.rooms, "rezervare.cf": input.landBookNumber, "rezervare.cadastral": input.cadastralNumber, "rezervare.uat": input.uat,
    "rezervare.parcare_nr": input.parkingNumber,
    "rezervare.termen_finalizare": input.completionDate ? printedDay(input.completionDate) : undefined,
    "rezervare.cota_drum_valoare": input.roadShareValue, "rezervare.cadastral_drum": input.roadCadastralNumber,
    "rezervare.pret": roAmount(input.priceEur), "rezervare.tva_cota": printedNumber(input.vatRate),
    "rezervare.pret_total": roAmount(Math.round(input.priceEur * (1 + input.vatRate / 100) * 100) / 100),
    "rezervare.credit": input.creditEur ? roAmount(input.creditEur) : undefined,
    "rezervare.suma": roAmount(input.reservationEur),
    "rezervare.data_act": printedDay(input.deedDate), "rezervare.localitate": input.locality,
    ...printedVars(printed),
  };
}

/* ------------------------------------------------------------------ */
/* Ce se păstrează pe contract și reîmprospătarea ciornei              */
/* ------------------------------------------------------------------ */

export type ReservationSnapshot = {
  input: ReservationInput;
  printed: ReservationPrinted;
  /** Ziua contractului (ora României), de la care se numără cele 60 de zile. */
  contractDay: string;
  /** Titlurile din blocul de semnături în a doua limbă, la contractele bilingve. */
  signatureTitles?: { agent: string; client: string } | null;
  /** Ultima recalculare, făcută la „Trimite la semnat”. */
  lockedAt?: string | null;
};

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {});

/** Datele rezervării de pe contract; `null` dacă lipsesc sau nu mai au forma așteptată. */
export function readReservation(data: unknown): ReservationSnapshot | null {
  const raw = record(record(data)["reservation"]);
  const input = reservationInput.safeParse(raw["input"]);
  const printed = record(raw["printed"]);
  if (!input.success || typeof printed["ron"] !== "number" || typeof printed["rate"] !== "number" || typeof printed["rateDay"] !== "string") return null;
  const titles = record(raw["signatureTitles"]);
  return {
    input: input.data,
    printed: {
      ron: printed["ron"], rate: printed["rate"], rateDay: printed["rateDay"],
      iban: typeof printed["iban"] === "string" ? printed["iban"] : null, bankName: typeof printed["bankName"] === "string" ? printed["bankName"] : null,
    },
    contractDay: typeof raw["contractDay"] === "string" ? raw["contractDay"] : printedToIso(String(record(data)["signingDate"] ?? "")),
    signatureTitles: typeof titles["agent"] === "string" && typeof titles["client"] === "string" ? { agent: titles["agent"], client: titles["client"] } : null,
    lockedAt: typeof raw["lockedAt"] === "string" ? raw["lockedAt"] : null,
  };
}

/** Ciornă de rezervare cu plata prin transfer, fără IBAN tipărit și fără bifa „Nu trece contul bancar în contract”: numai atenționare (RZ7). */
export function reservationIbanMissing(contract: { kind: string; status: string; data: unknown }): boolean {
  if (!isReservation(contract.kind) || contract.status !== "draft") return false;
  const saved = readReservation(contract.data);
  return saved !== null && saved.input.reservationMethod === "transfer" && !omitsBankAccount(saved.input) && !saved.printed.iban?.trim();
}

type Paragraph = { ro: string; translated: string; values?: string[] };
const replaceAll = (text: string, from: string, to: string) => text.split(from).join(to);

/** Înlocuiește valorile în rândul tradus; `null` dacă o valoare veche nu mai este acolo (rând corectat de mână). */
function swapValues(text: string, pairs: readonly (readonly [string, string])[]): string | null {
  let out = text;
  for (const [from, to] of pairs) {
    if (from === to) continue;
    if (!out.includes(from)) return null;
    out = replaceAll(out, from, to);
  }
  return out;
}

/**
 * RZ7: la un contract bilingv, rândul cu plata tradus și în cealaltă variantă (cu cont / fără cont), ca textul să poată
 * trece dintr-una în alta fără traducere nouă. `base` = traducerea rândului din contract așa cum a scris-o aplicația:
 * dacă agentul a corectat rândul, el rămâne al lui. `printed` = contul scris în varianta de rezervă (`iban` `null` = linie).
 */
export type ReservationPaymentAlt = { ro: string; translated: string; values?: string[]; base: string; printed: ReservationBank };
function readPaymentAlt(raw: unknown): ReservationPaymentAlt | null {
  const alt = record(raw);
  const printed = record(alt["printed"]);
  if (typeof alt["ro"] !== "string" || typeof alt["translated"] !== "string" || typeof alt["base"] !== "string") return null;
  return {
    ro: alt["ro"], translated: alt["translated"], base: alt["base"],
    ...(Array.isArray(alt["values"]) ? { values: alt["values"].filter((value): value is string => typeof value === "string") } : {}),
    printed: { iban: typeof printed["iban"] === "string" ? printed["iban"] : null, bankName: typeof printed["bankName"] === "string" ? printed["bankName"] : null },
  };
}

/**
 * RZ7: rândul cu plata în cealaltă variantă, de tradus o dată la crearea unui contract bilingv. `null` = nu există
 * (numerar, bifa pusă) sau șablonul agenției are plata pe mai multe rânduri; atunci trecerea se semnalează, nu se ghicește.
 */
export function reservationPaymentAltLine(template: string, input: ReservationInput, people: ReservationPeople, printed: ReservationPrinted):
  { main: string; alt: string; printed: ReservationBank } | null {
  if (input.reservationMethod !== "transfer" || omitsBankAccount(input)) return null;
  const account = accountOf(printed);
  const other: ReservationAccount = account.iban ? { iban: false, bank: false } : { iban: true, bank: false };
  const main = expandReservationTemplate(template, input, people, account).split("\n");
  const alt = expandReservationTemplate(template, input, people, other).split("\n");
  if (main.length !== alt.length) return null;
  const changed = main.flatMap((line, index) => (line === alt[index] ? [] : [index]));
  if (changed.length !== 1) return null;
  const index = changed[0]!;
  // Varianta „cu cont” a unui contract fără IBAN se traduce cu linia de completat în locul lui; IBAN-ul real îi ia locul mai târziu.
  return { main: main[index]!, alt: alt[index]!, printed: { iban: null, bankName: null } };
}

export type ReservationRefresh = { body: string; data: Record<string, unknown>; changed: boolean; warnings: string[] };

/** Un cont scris de mână pe restul rândului: fragmentul fără cont nu se mai completează singur. */
const HAND_ACCOUNT = /IBAN|\bRO\d{2}/i;
/** Linia de completat din traducerea unei ciorne dinainte de RZ7, cu „IBAN” în fața ei. */
const BLANK_IN_TRANSLATION = new RegExp(`[,，、،]?\\s*IBAN[:：]?\\s*${IBAN_BLANK}`);

/**
 * Reîmprospătează fragmentele scrise de aplicație (leii, cursul și data lui; contul bancar) într-o ciornă.
 * Se înlocuiește numai fragmentul exact tipărit înainte: dacă agentul l-a schimbat de mână, textul lui rămâne și
 * se întoarce un avertisment. La contractele bilingve valorile se înlocuiesc în ambele coloane, fără traducere nouă.
 * `rate`/`bank` `undefined` = nu s-au putut citi acum; partea lor rămâne cum este.
 * RZ7: fără IBAN sau cu bifa „Nu trece contul bancar în contract”, fragmentul este cel fără cont; linia de completat
 * dintr-o ciornă veche dispare, iar IBAN-ul completat mai târziu intră singur.
 */
export function refreshReservation(
  contract: { body: string; data: unknown },
  fresh: { rate?: BnrRate | null | undefined; bank?: ReservationBank | null | undefined },
): ReservationRefresh {
  const data = record(contract.data);
  const saved = readReservation(data);
  if (!saved) return { body: contract.body, data, changed: false, warnings: [] };
  const { input } = saved;
  let printed = saved.printed;
  let body = contract.body;
  const warnings: string[] = [];
  const translation = record(data["translation"]);
  const translatedBody = record(translation["body"]);
  let rows = Array.isArray(translatedBody["paragraphs"]) ? translatedBody["paragraphs"] as Paragraph[] : null;
  const savedAlt = readPaymentAlt(record(data["reservation"])["paymentAlt"]);
  let alt = savedAlt;

  type Rewrite = (row: Paragraph, ro: string) => Paragraph | null;
  /** Rândul tradus cu valorile schimbate; varianta de rezervă a plății ține pasul cu el. */
  const byValues = (pairs: readonly (readonly [string, string])[], insert: { after: string; text: string } | null): Rewrite => (row, ro) => {
    let translated = swapValues(row.translated, pairs);
    if (translated !== null && insert) translated = translated.includes(insert.after) ? translated.replace(insert.after, `${insert.after}${insert.text}`) : null;
    if (translated === null) return null;
    const swap = new Map(pairs);
    const values = row.values?.map((value) => swap.get(value) ?? value);
    if (alt && alt.base === row.translated) alt = { ...alt, base: translated };
    return { ro, translated, ...(values ? { values: insert ? [...values, insert.text.replace(/^, /, "")] : values } : {}) };
  };
  const apply = (from: string, to: string, next: ReservationPrinted, rewrite: Rewrite, warning: string, lineOk: (rest: string) => boolean = () => true) => {
    if (from === to) { printed = next; return; }
    const touches = (line: string) => line.includes(from) && lineOk(line.slice(line.indexOf(from) + from.length));
    const swapLine = (line: string) => (touches(line) ? replaceAll(line, from, to) : line);
    const lines = body.split("\n");
    if (!lines.some(touches)) { warnings.push(warning); return; }
    if (rows) {
      const updated: Paragraph[] = [];
      const keep = alt;
      for (const row of rows) {
        if (!touches(row.ro)) { updated.push(row); continue; }
        const made = rewrite(row, swapLine(row.ro));
        if (made === null) { alt = keep; warnings.push(warning); return; }
        updated.push(made);
      }
      rows = updated;
    }
    body = lines.map(swapLine).join("\n");
    printed = next;
  };

  if (fresh.rate) {
    const next: ReservationPrinted = { ...printed, ron: ronFor(input.reservationEur, fresh.rate.rate), rate: fresh.rate.rate, rateDay: fresh.rate.day };
    const pairs: (readonly [string, string])[] = [
      [printedRon(printed.ron), printedRon(next.ron)], [printedRate(printed.rate), printedRate(next.rate)], [printedDay(printed.rateDay), printedDay(next.rateDay)],
    ];
    const from = rateFragment(printed), to = rateFragment(next);
    const before = body;
    apply(from, to, next, byValues(pairs, null), RESERVATION_RATE_EDITED);
    // Varianta de rezervă a rândului cu plata are aceleași sume: se aduce la zi odată cu textul, altfel nu mai poate fi folosită.
    if (alt && body !== before && alt.ro.includes(from)) {
      const translated = swapValues(alt.translated, pairs);
      const swap = new Map(pairs);
      alt = translated === null ? null : { ...alt, ro: replaceAll(alt.ro, from, to), translated, ...(alt.values ? { values: alt.values.map((value) => swap.get(value) ?? value) } : {}) };
    }
  }
  if (fresh.bank !== undefined && input.reservationMethod === "transfer") {
    const next: ReservationPrinted = { ...printed, ...reservationPrintedBank(input, fresh.bank) };
    const ibanText = (value: Pick<ReservationPrinted, "iban">) => (filled(value.iban) ? formatIban(value.iban) : IBAN_BLANK);
    /** Perechile și adaosul cu care un rând tradus „cu cont” trece de la un cont la altul; `null` = banca scoasă nu se poate șterge fără traducere. */
    const accountSwap = (was: Pick<ReservationPrinted, "iban" | "bankName">) => {
      const hadBank = filled(was.bankName), hasBank = filled(next.bankName);
      if (hadBank && !hasBank) return null;
      const pairs: (readonly [string, string])[] = [[ibanText(was), ibanText(next)]];
      if (hadBank && hasBank) pairs.push([was.bankName!, next.bankName!]);
      // Banca apărută după crearea unui contract bilingv: în a doua coloană intră numele ei, după IBAN, fără cuvinte de tradus.
      return { pairs, insert: !hadBank && hasBank ? { after: ibanText(next), text: `, ${next.bankName}` } : null };
    };
    // Ciornele dinainte de RZ7 fără IBAN au linia de completat în text.
    const wasAccount = filled(printed.iban) || body.includes(accountFragment(printed));
    const from = wasAccount ? accountFragment(printed) : TRANSFER_PLAIN;
    const to = paymentFragment("transfer", next);
    const isAccount = filled(next.iban);
    /** Trecerea între „cu cont” și „fără cont” într-un rând tradus: varianta de rezervă, tradusă la creare. */
    const byAlt: Rewrite = (row, ro) => {
      const spare = alt;
      if (!spare || spare.base !== row.translated) return null;
      let text = { ro: spare.ro, translated: spare.translated as string | null, values: spare.values };
      if (isAccount) {
        const swap = accountSwap(spare.printed);
        if (!swap) return null;
        const made = byValuesPlain(text, swap.pairs, swap.insert);
        if (!made) return null;
        text = { ...made, ro: replaceAll(spare.ro, accountFragment({ ...printed, ...spare.printed }), to) };
      }
      if (text.ro !== ro || text.translated === null) return null;
      alt = { ro: row.ro, translated: row.translated, ...(row.values ? { values: row.values } : {}), base: text.translated, printed: { iban: printed.iban, bankName: printed.bankName } };
      return { ro, translated: text.translated, ...(text.values ? { values: text.values } : {}) };
    };
    /** Ciornă bilingvă dinainte de RZ7: linia de completat se scoate și din rândul tradus, dacă este acolo cum a scris-o aplicația. */
    const byBlank: Rewrite = (row, ro) => {
      if (alt || filled(printed.iban) || filled(printed.bankName) || !BLANK_IN_TRANSLATION.test(row.translated)) return null;
      const values = row.values?.filter((value) => value !== IBAN_BLANK);
      return { ro, translated: row.translated.replace(BLANK_IN_TRANSLATION, ""), ...(values ? { values } : {}) };
    };
    if (wasAccount && isAccount) {
      const swap = accountSwap(printed);
      if (rows && !swap && from !== to) warnings.push(RESERVATION_PAYMENT_EDITED);
      else apply(from, to, next, byValues(swap?.pairs ?? [], swap?.insert ?? null), RESERVATION_PAYMENT_EDITED);
    } else if (wasAccount) {
      apply(from, to, next, (row, ro) => byAlt(row, ro) ?? byBlank(row, ro), RESERVATION_PAYMENT_EDITED);
    } else {
      apply(from, to, next, byAlt, RESERVATION_PAYMENT_EDITED, (rest) => !HAND_ACCOUNT.test(rest));
    }
  }

  const changed = body !== contract.body || JSON.stringify(printed) !== JSON.stringify(saved.printed) || JSON.stringify(alt) !== JSON.stringify(savedAlt);
  if (!changed) return { body, data, changed, warnings };
  const { paymentAlt: _old, ...reservation } = record(data["reservation"]);
  const nextData: Record<string, unknown> = { ...data, reservation: { ...reservation, printed, ...(alt ? { paymentAlt: alt } : {}) } };
  if (rows && body !== contract.body) {
    nextData["translation"] = {
      ...translation,
      body: { ...translatedBody, ro: rows.map((row) => row.ro).join("\n"), translated: rows.map((row) => row.translated).join("\n"), paragraphs: rows },
    };
  }
  return { body, data: nextData, changed, warnings };
}

/** Valorile schimbate într-un rând tradus care nu este (încă) în contract. */
function byValuesPlain(row: { ro: string; translated: string | null; values?: string[] | undefined }, pairs: readonly (readonly [string, string])[], insert: { after: string; text: string } | null) {
  let translated = row.translated === null ? null : swapValues(row.translated, pairs);
  if (translated !== null && insert) translated = translated.includes(insert.after) ? translated.replace(insert.after, `${insert.after}${insert.text}`) : null;
  if (translated === null) return null;
  const swap = new Map(pairs);
  const values = row.values?.map((value) => swap.get(value) ?? value);
  return { ro: row.ro, translated, values: values ? (insert ? [...values, insert.text.replace(/^, /, "")] : values) : undefined };
}

/** Ce oprește trimiterea la semnat a unei ciorne de rezervare; `null` = poate pleca. RZ7: lipsa IBAN-ului nu oprește nimic. */
export function reservationSendRefusal(input: { snapshot: ReservationSnapshot; today: string; rate: BnrRate | null }): string | null {
  const date = reservationDateRefusal({ deedDate: input.snapshot.input.deedDate, contractDay: input.snapshot.contractDay, today: input.today });
  if (date) return date;
  if (!input.rate) return BNR_RATE_UNAVAILABLE;
  return null;
}
