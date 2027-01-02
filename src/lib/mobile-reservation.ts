// RZ3 — „Contract de rezervare” în aplicația de telefon: formele trimise telefonului. Modul pur.
// Regulile stau în `contracts/reservation.ts` și `contracts/reservation-form.ts`; aici ele sunt doar chemate și
// răspunsul lor este așezat pentru ecranul mic. CNP-ul, seria și numărul actului nu apar întregi în niciun răspuns.
import { MAX_PERSONS_PER_SIDE } from "@/lib/contracts/co-parties";
import { documentLabels } from "@/lib/contracts/c3-fields";
import { emptyPartyIdState, idGenerationBlockers, type IdFormKey, type PartyIdState } from "@/lib/contracts/id/form-state";
import { SCAN_DOC_TYPE_LABELS } from "@/lib/contracts/id/scan";
import { NUMBER_SERIES_NOTE, SECOND_PERSON_DROP, payloadParty, type NewContractParty } from "@/lib/contracts/new-contract";
import {
  BNR_RATE_UNAVAILABLE, RESERVATION_DOC_TYPES, RESERVATION_IBAN_AGENT_HINT, RESERVATION_IBAN_NOTICE, RESERVATION_IBAN_ADMIN_ACTION,
  RESERVATION_KIND, RESERVATION_KIND_LABEL, RESERVATION_MAX_DAYS, RESERVATION_ROLE_LABELS, RESERVATION_SECOND_BUYER, reservationBuyerDocType,
  type BnrRate, type ReservationBank,
} from "@/lib/contracts/reservation";
import {
  RESERVATION_DEED_DATE_MISSING, checkReservationForm, emptyReservationForm, reservationBuyerProblem, reservationDeedDateProblem, reservationFormWarnings,
  reservationPreviewText, reservationRateLine, type ReservationForm, type ReservationPreviewParty,
} from "@/lib/contracts/reservation-form";
import { RESERVATION_LAYOUT } from "@/lib/contracts/reservation-layout";
import { maskCnp } from "@/lib/contracts/templates";

/** Calea paginii de pe site unde administratorul completează contul bancar al agenției. */
export const MOBILE_RESERVATION_BANK_PATH = "/app/settings?tab=agency#cont-bancar";
/** RZ7: ce trimite o versiune a aplicației care știe să deseneze o bifă; celelalte nu primesc câmpul (valoare lipsă = nebifat). */
export const MOBILE_RESERVATION_KNOWS_CHECK = "check";
/** Ce trimite o versiune a aplicației care cunoaște tipul, ca să îl primească în filtrele listei. */
export const MOBILE_RESERVATION_KNOWS = RESERVATION_KIND;
export const MOBILE_RESERVATION_FILTER = { value: RESERVATION_KIND as string, label: RESERVATION_KIND_LABEL };
export const MOBILE_RESERVATION_DATE_HINT = `Rezervarea poate dura cel mult ${RESERVATION_MAX_DAYS} de zile.`;
export const MOBILE_RESERVATION_READY = "Datele sunt complete. Contractul se creează ca ciornă și îl poți citi înainte de a-l trimite la semnat.";

/** Pașii de pe ecranul mic: secțiunile formularului de pe site, câte una sau două pe pas, în aceeași ordine. */
export const MOBILE_RESERVATION_STEPS: readonly { title: string; sections: readonly string[] }[] = [
  { title: "Apartamentul", sections: ["apartment"] },
  { title: "Cotele indivize", sections: ["shares"] },
  { title: "Cumpărătorul", sections: ["buyer"] },
  { title: "Prețul și suma de rezervare", sections: ["price", "reservation"] },
  { title: "Notarul și agenția", sections: ["notary", "agency"] },
];

const FORM_KEYS = Object.keys(emptyReservationForm()) as (keyof ReservationForm)[];
/** Valorile primite de la telefon, ca formular al site-ului; o cheie lipsă ia valoarea implicită. */
export function reservationFormOf(values: Partial<Record<string, string>>): ReservationForm {
  const blank = emptyReservationForm() as Record<string, string>;
  return Object.fromEntries(FORM_KEYS.map((key) => [key, typeof values[key] === "string" ? values[key] : blank[key]])) as ReservationForm;
}

const secondAllowed = MAX_PERSONS_PER_SIDE >= 2;
const BUYER_LABEL = RESERVATION_ROLE_LABELS["client"] ?? "Cumpărător";

export function mobileReservationFormInfo(input: {
  templates: { id: string; name: string; isPlatform: boolean }[];
  series: { kind: string; series: string | null }[] | null;
  readiness: { blocked: string | null; warning: string | null; templates: Record<string, string> };
  locality: string | null;
  today: string;
  start: { id: string; label: string; form: ReservationForm; fill: Record<string, string> } | null;
  /** Ce spune versiunea aplicației că știe; fără „check”, bifele nu se trimit. */
  knows?: readonly string[] | undefined;
}) {
  const checks = input.knows?.includes(MOBILE_RESERVATION_KNOWS_CHECK) === true;
  const templates = [...input.templates].sort((a, b) => Number(a.isPlatform) - Number(b.isPlatform));
  const note = [
    input.readiness.blocked ?? (templates[0] ? input.readiness.templates[templates[0].id] : null),
    input.readiness.warning,
    input.series !== null && !input.series.some((row) => row.kind === RESERVATION_KIND && row.series) ? NUMBER_SERIES_NOTE : null,
  ].filter((part): part is string => Boolean(part)).join(" ") || null;
  const sections = new Map(RESERVATION_LAYOUT.map((section) => [section.key as string, section]));
  return {
    kind: RESERVATION_KIND as string,
    label: RESERVATION_KIND_LABEL,
    filter: MOBILE_RESERVATION_FILTER,
    templates: templates.map((template) => ({ id: template.id, name: `${template.name}${template.isPlatform ? " · Habitoo" : ""}` })),
    note,
    steps: MOBILE_RESERVATION_STEPS.map((step) => ({
      title: step.title,
      sections: step.sections.flatMap((key) => {
        const section = sections.get(key);
        return section ? [{
          key: section.key as string,
          title: section.title,
          fields: section.fields.filter((field) => checks || field.type !== "check").map((field) => ({
            field: field.field as string, type: field.type as string, label: field.label,
            options: (field.options ?? []).map((option) => ({ value: option.value, label: option.label })),
            placeholder: field.placeholder ?? null, maxLength: field.maxLength ?? null,
            shownWhen: field.shownWhen ? { field: field.shownWhen.field as string, values: [...field.shownWhen.values] } : null,
          })),
        }] : [];
      }),
    })),
    defaults: input.start?.form ?? emptyReservationForm(input.locality ?? ""),
    buyer: {
      label: BUYER_LABEL, title: BUYER_LABEL, linkable: true,
      second: secondAllowed
        ? { add: RESERVATION_SECOND_BUYER.add, drop: SECOND_PERSON_DROP, title: RESERVATION_SECOND_BUYER.title, label: RESERVATION_SECOND_BUYER.label, linkable: RESERVATION_SECOND_BUYER.linkable }
        : null,
    },
    docType: { label: "Tip act", options: RESERVATION_DOC_TYPES.map((value) => ({ value: value as string, label: SCAN_DOC_TYPE_LABELS[value] })) },
    today: input.today,
    start: input.start ? { id: input.start.id, label: input.start.label, fill: input.start.fill } : null,
  };
}

type Party = NewContractParty;
const asParty = (party: Record<string, unknown>): Party => party as unknown as Party;

/** Cumpărătorii așa cum pleacă la creare, cu aceeași funcție ca la celelalte tipuri. */
export function reservationBuyers(draft: { buyer: Record<string, unknown>; buyer2?: Record<string, unknown> | undefined }) {
  return [
    payloadParty(asParty(draft.buyer), "client", true),
    ...(draft.buyer2 && secondAllowed ? [payloadParty(asParty(draft.buyer2), "client", RESERVATION_SECOND_BUYER.linkable)] : []),
  ];
}

/** Câmpurile „de verificat” și domiciliul lipsă la actul cu cip, ca la celelalte tipuri. */
export function reservationBuyerBlockers(draft: { buyer: Record<string, unknown>; buyer2?: Record<string, unknown> | undefined }): string[] {
  const row = (label: string, raw: Record<string, unknown>) => {
    const party = asParty(raw);
    const state: PartyIdState = { ...emptyPartyIdState, scanned: party.scanned === true, pending: (party.pending ?? []) as IdFormKey[], needsAddress: party.needsAddress === true };
    return { label, state, address: party.address ?? "" };
  };
  return idGenerationBlockers([row(BUYER_LABEL, draft.buyer), ...(draft.buyer2 && secondAllowed ? [row(RESERVATION_SECOND_BUYER.label, draft.buyer2)] : [])]);
}

const MASKED_SERIES = "••";
const MASKED_NUMBER = "••••";
const MASKED_CNP = "•".repeat(13);

type Buyer = ReturnType<typeof reservationBuyers>[number];
/** Pe telefon datele actului nu apar întregi: cele scrise se maschează, cele de pe fișa clientului apar ca puncte. */
function maskedBuyer(buyer: Buyer, stored: { docType: string | null } | null): Buyer {
  return {
    ...buyer,
    docType: reservationBuyerDocType(buyer.docType, null, stored?.docType) as NonNullable<Buyer["docType"]>,
    cnp: buyer.cnp ? maskCnp(buyer.cnp) : stored ? MASKED_CNP : undefined,
    idSeries: buyer.idSeries ? MASKED_SERIES : stored ? MASKED_SERIES : undefined,
    idNumber: buyer.idNumber ? MASKED_NUMBER : stored ? MASKED_NUMBER : undefined,
  };
}

export type MobileReservationContext = {
  today: string; rate: BnrRate | null; bankRead: boolean; bank: ReservationBank | null; isAdmin: boolean;
  org: Record<string, unknown> | null; profile: { full_name?: string | null; phone?: string | null; email?: string | null } | null;
};

/**
 * Răspunsul la fiecare modificare: textul contractului (aceeași funcție ca pe site), mesajele pe câmp, atenționările
 * (cele două avertismente, cursul, data, IBAN-ul) și dacă se poate crea. Nimic de aici nu este o regulă nouă.
 */
export function mobileReservationAnswer(input: {
  templateBody: string | null;
  form: ReservationForm;
  context: MobileReservationContext;
  agent: ReservationPreviewParty;
  buyers: Buyer[];
  /** Actul salvat pe fișa clientului legat, pentru fiecare cumpărător; `null` = fără fișă sau fără acces. */
  stored: ({ docType: string | null } | null)[];
  blockers: string[];
  agencyProblem: string | null;
  notes: string[];
  bankUrl: string;
  property?: Record<string, unknown> | null;
}) {
  const { form, context } = input;
  const check = checkReservationForm(form, context.today);
  const buyerProblem = reservationBuyerProblem(input.buyers);
  const dateProblem = reservationDeedDateProblem(form.deedDate, context.today);
  const errors = Object.entries({ ...check.errors, ...(buyerProblem ? { buyer: buyerProblem } : {}) }).map(([field, message]) => ({
    field, message: message as string,
    // Ca pe site: data în trecut sau prea îndepărtată se spune imediat; restul, după prima încercare de creare.
    always: field === "deedDate" && dateProblem !== null && dateProblem !== RESERVATION_DEED_DATE_MISSING,
  }));
  const warnings = reservationFormWarnings(form, context.rate);
  const transfer = form.reservationMethod === "transfer";
  // RZ7: numai atenționare; cu bifa „Nu trece contul bancar în contract” dispare.
  const ibanMissing = transfer && form.omitBankAccount !== "yes" && context.bankRead && !context.bank?.iban;
  const notices: { field: string; tone: string; title: string | null; text: string; action: { label: string; url: string } | null }[] = [];
  const notice = (field: string, tone: "warn" | "bad" | "info", text: string | null, more: { title?: string; action?: { label: string; url: string } } = {}) => {
    if (text) notices.push({ field, tone, title: more.title ?? null, text, action: more.action ?? null });
  };
  notice("reservationEur", "bad", context.rate ? null : BNR_RATE_UNAVAILABLE);
  notice("reservationEur", "warn", warnings.amount);
  notice("reservationMethod", "warn", warnings.method);
  if (ibanMissing) {
    notice("reservationMethod", "warn", context.isAdmin ? RESERVATION_IBAN_NOTICE : `${RESERVATION_IBAN_NOTICE} ${RESERVATION_IBAN_AGENT_HINT}`, {
      ...(context.isAdmin ? { action: { label: RESERVATION_IBAN_ADMIN_ACTION, url: input.bankUrl } } : {}),
    });
  }
  notice("deedDate", "info", dateProblem === RESERVATION_DEED_DATE_MISSING ? MOBILE_RESERVATION_DATE_HINT : null);
  const shown = input.buyers.map((buyer, index) => maskedBuyer(buyer, input.stored[index] ?? null));
  const text = input.templateBody === null ? [] : reservationPreviewText({
    templateBody: input.templateBody, form, rate: context.rate, bank: context.bank, org: context.org, profile: context.profile,
    parties: [input.agent, ...shown], property: input.property ?? null,
  }).split("\n");
  const problems = [...(input.agencyProblem ? [input.agencyProblem] : []), ...errors.map((error) => error.message), ...input.blockers];
  return {
    text,
    errors,
    notices,
    rateLine: reservationRateLine(form.reservationEur, context.rate),
    docTypes: shown.map((buyer) => ({ value: buyer.docType as string, printed: documentLabels[buyer.docType as string] ?? "" })),
    problems,
    notes: [...(problems.length === 0 ? [MOBILE_RESERVATION_READY] : []), ...input.notes],
    canCreate: problems.length === 0 && check.input !== null,
  };
}
