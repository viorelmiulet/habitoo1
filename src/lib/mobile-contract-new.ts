// MB4 — „Contract nou” în aplicația de telefon: formele trimise telefonului și propozițiile lui. Modul pur.
// Regulile (părțile fiecărui tip, valorile implicite, cererea de creare) stau în `contracts/new-contract.ts`.
import { CLIENT_CAPACITIES, COMMISSION_PAYMENT_MOMENTS, defaultC5Form, TRANSACTION_TYPES, USE_PURPOSES } from "@/lib/contracts/c5";
import { applyScanResult, ID_WARNING_MESSAGES } from "@/lib/contracts/id/form-state";
import { SCAN_DOC_TYPES, SCAN_DOC_TYPE_LABELS, type ScanDocType, type ScanResult } from "@/lib/contracts/id/scan";
import { CONTRACT_LANGUAGES } from "@/lib/contracts/languages";
import {
  defaultClassicForm, emptyNewContractParty, EXCLUSIVE_PROPERTY_LABELS, newContractKinds, newContractSlots, newContractStartTarget, NUMBER_SERIES_NOTE, numberedKind,
  allowsSecondPerson, SECOND_PERSON, SECOND_PERSON_DROP,
} from "@/lib/contracts/new-contract";
import { INVENTORY_CONDITIONS } from "@/lib/contracts/templates";

export const MOBILE_CONTRACT_NO_LANGUAGE = "Fără (doar în română)";
export const MOBILE_CONTRACT_INVALID = "Unele date nu sunt valide. Verifică formularul și încearcă din nou.";
export const MOBILE_CONTRACT_NO_TEMPLATE = "Șablonul documentului nu este disponibil.";
export const MOBILE_CONTRACT_SCAN_FAILED = "Actul nu a putut fi citit acum. Încearcă din nou sau completează manual.";
export const MOBILE_CONTRACT_SCAN_EMPTY = "Adaugă o fotografie a actului.";
export const MOBILE_CONTRACT_STORED_NOTE = "Datele actului sunt salvate pe fișa clientului și se completează automat la creare.";
export const MOBILE_CONTRACT_NEEDS_ADDRESS =
  "Buletinul cu cip nu are domiciliul tipărit. Fotografiază certificatul de atestare a domiciliului sau completează domiciliul manual.";
export const MOBILE_CONTRACT_PROPERTY_MISSING = "Proprietatea nu există sau nu ai acces la ea.";
export const MOBILE_CONTRACT_CONTACT_MISSING = "Contactul nu există sau nu ai acces la el.";

/** Cum se încadrează fiecare tip de act, ca în panoul de scanare de pe site. */
const FRAMING_HINTS: Record<ScanDocType, string> = {
  ci: "Fotografiază fața buletinului: tot cardul în cadru, cu cele două rânduri de jos complete.",
  cei: "Fotografiază fața și spatele cardului. Pe spate, cele trei rânduri de jos trebuie să intre complet în cadru.",
  pasaport: "Fotografiază pagina cu poza: cele două rânduri de jos trebuie să intre complet, fără reflexii.",
  permis_sedere: "Fotografiază fața și spatele permisului; rândurile de jos trebuie să intre complet.",
  altul: "Tot actul în cadru, drept, cu textul lizibil.",
};

/** Propoziția pentru un câmp respins de schema de pe site. */
const FIELD_SENTENCES: [RegExp, string][] = [
  [/email$/, "Emailul unei părți nu este valid."],
  [/fullName$/, "Numele unei părți este prea scurt sau prea lung."],
  [/^inventory/, "Inventarul are un articol fără nume, cu o cantitate greșită sau cu o stare necunoscută."],
  [/^(durationMonths|fields\.durationMonths)$/, "Durata nu este validă."],
  [/^(price|deposit)$/, "Suma nu este validă."],
  [/^commission$/, "Comisionul este prea lung (cel mult 60 de caractere)."],
  [/^secondLanguage$/, "Limba aleasă nu este disponibilă pentru contracte."],
  [/^fields\./, "Unul dintre câmpurile contractului nu este valid."],
];
export function mobileContractFieldProblems(paths: string[]): string[] {
  const out = new Set<string>();
  for (const path of paths) out.add(FIELD_SENTENCES.find(([test]) => test.test(path))?.[1] ?? MOBILE_CONTRACT_INVALID);
  return [...out];
}

/** O propoziție scrisă de regulile contractelor (nu un text tehnic al bazei de date). */
export function mobileContractRuleSentence(message: string): boolean {
  return /^[A-ZĂÂÎȘȚ]/.test(message) && /[.!]$/.test(message) && message.length <= 300 && !/["_{}]|violates|constraint|relation|JSON|schema cache/.test(message);
}

export function mobileContractFormChoices(input: {
  templates: { id: string; kind: string; name: string; isPlatform: boolean }[];
  series: { kind: string; series: string | null }[] | null;
  agencyCity: string | null;
  now?: Date;
  /** CR2: ce oprește sau însoțește un contract nou; ajunge în nota fiecărui tip, pe care telefonul o arată deja. */
  readiness?: { blocked: string | null; warning: string | null; templates: Record<string, string> } | undefined;
}) {
  const note = (...parts: (string | null | undefined)[]) => parts.filter((part): part is string => Boolean(part)).join(" ") || null;
  const sorted = (kind: string) => input.templates.filter((template) => template.kind === kind).sort((a, b) => Number(a.isPlatform) - Number(b.isPlatform));
  return {
    kinds: newContractKinds().map(({ kind, label }) => ({
      kind,
      label,
      // Șablonul agenției are prioritate față de cel standard Habitoo.
      templates: input.templates
        .filter((template) => template.kind === kind)
        .sort((a, b) => Number(a.isPlatform) - Number(b.isPlatform))
        .map((template) => ({ id: template.id, name: `${template.name}${template.isPlatform ? " · Habitoo" : ""}` })),
      note: note(
        input.readiness?.blocked ?? (sorted(kind)[0] ? input.readiness?.templates[sorted(kind)[0]!.id] : null),
        input.readiness?.warning,
        numberedKind(kind) && input.series !== null && !input.series.some((row) => row.kind === kind && row.series) ? NUMBER_SERIES_NOTE : null,
      ),
      slots: newContractSlots(kind).map(({ target, label: slotLabel, title, linkable }) => {
        // DP2: a doua persoană, cu denumirile din fereastra de pe site, doar unde regula comună o admite.
        const { add, title: secondTitle, label: secondLabel, linkable: secondLinkable } = SECOND_PERSON[target];
        return {
          target, label: slotLabel, title, linkable,
          ...(allowsSecondPerson(target) ? { second: { add, drop: SECOND_PERSON_DROP, title: secondTitle, label: secondLabel, linkable: secondLinkable } } : {}),
        };
      }),
      inventory: kind === "rent_agreement",
      startTarget: newContractStartTarget(kind),
    })),
    languages: CONTRACT_LANGUAGES.map(({ code, name, nativeName }) => ({ code: code as string, name: name as string, nativeName: nativeName as string })),
    noLanguageLabel: MOBILE_CONTRACT_NO_LANGUAGE,
    choices: {
      clientCapacities: [...CLIENT_CAPACITIES] as string[],
      transactionTypes: [...TRANSACTION_TYPES] as string[],
      paymentMoments: [...COMMISSION_PAYMENT_MOMENTS] as string[],
      usePurposes: [...USE_PURPOSES] as string[],
      inventoryConditions: [...INVENTORY_CONDITIONS] as string[],
      docTypes: SCAN_DOC_TYPES.map((value) => ({ value: value as string, label: SCAN_DOC_TYPE_LABELS[value], hint: FRAMING_HINTS[value] })),
      exclusiveProperty: Object.entries(EXCLUSIVE_PROPERTY_LABELS).map(([value, label]) => ({ value, label })),
    },
    defaults: { classic: defaultClassicForm(), c5: defaultC5Form(input.agencyCity, input.now), party: emptyNewContractParty() },
    texts: {
      scanPrivacy: "Fotografiile nu se salvează nicăieri. Verifică datele completate.",
      scanHint: "Tot actul în cadru, drept, fără reflexii și cu textul lizibil. Pentru CEI, pașaport și permis, rândurile de jos trebuie să intre complet.",
      inventoryNote: "Anexa se include în același PDF și se semnează împreună cu contractul.",
      translationWait: "Durează mai mult, pentru că se traduce tot textul.",
    },
  };
}

/** Rezultatul citirii actului, ca valori de formular și stare de verificat; imaginile nu trec pe aici. */
export function mobileContractScanAnswer(result: ScanResult) {
  const { values, state } = applyScanResult(result);
  return {
    read: true,
    message: null,
    values,
    docType: result.docType,
    addressSource: result.addressSource ?? (values.address ? ("act" as const) : null),
    verified: state.verified as string[],
    pending: state.pending.map((field) => ({ field: field as string, reasons: state.flags[field] ?? [] })),
    warnings: state.warnings.map((warning) => ID_WARNING_MESSAGES[warning] ?? warning),
    needsAddress: state.needsAddress,
    needsAddressNote: state.needsAddress ? MOBILE_CONTRACT_NEEDS_ADDRESS : null,
  };
}

export const mobileContractScanRefusal = (message: string) => ({
  read: false, message, values: {}, docType: null, addressSource: null, verified: [] as string[], pending: [] as { field: string; reasons: string[] }[],
  warnings: [] as string[], needsAddress: false, needsAddressNote: null,
});
