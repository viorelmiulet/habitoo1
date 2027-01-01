/**
 * BI2: marcaje pentru traducerea contractelor. Valorile din contract (nume, acte, adrese,
 * numere, date) devin `[[V1]]`, `[[V2]]`… și nu ajung niciodată la AI; valorile fără date
 * personale care trebuie traduse (calitate, tip, destinație…) devin `[[T1]]`… și se traduc
 * separat. Textul cu marcaje iese din ACEEAȘI funcție de randare ca textul românesc.
 * Modul pur.
 */
import { renderGdprNotice } from "./gdpr-notice";
import { commissionIsSum, printedCommission } from "./printed";
import {
  renderExclusiveRepresentation, renderRentalAgreement, renderTemplate,
  type ExclusiveRepresentationValues, type RentalAgreementValues, type TemplateVars,
} from "./templates";

export const MARKER_PATTERN = /\[\[[VT]\d+\]\]/g;
const hasLetter = (text: string) => /\p{L}/u.test(text);
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export class MarkerBook {
  private readonly fixedByValue = new Map<string, string>();
  private readonly textByValue = new Map<string, string>();
  private readonly nameWords = new Set<string>();
  /** marcaj → valoarea exactă din contract (nu se trimite niciodată). */
  readonly values = new Map<string, string>();
  /** marcaj → textul românesc de tradus. */
  readonly texts = new Map<string, string>();

  fixed(value: string): string {
    let marker = this.fixedByValue.get(value);
    if (!marker) {
      marker = `[[V${this.fixedByValue.size + 1}]]`;
      this.fixedByValue.set(value, marker);
      this.values.set(marker, value);
    }
    return marker;
  }

  text(value: string): string {
    let marker = this.textByValue.get(value);
    if (!marker) {
      marker = `[[T${this.textByValue.size + 1}]]`;
      this.textByValue.set(value, marker);
      this.texts.set(marker, value);
    }
    return marker;
  }

  /** Cuvintele unui nume se caută și separat în textele scrise liber. */
  name(value: string) {
    for (const word of value.split(/[^\p{L}]+/u)) if (word.length >= 3) this.nameWords.add(word);
  }

  /** Valorile care se înlocuiesc cu marcaj dacă apar într-un text scris liber, cele lungi primele. */
  personalValues(strict = false): string[] {
    const found = new Set<string>(this.nameWords);
    for (const value of this.fixedByValue.keys()) {
      const text = value.trim();
      if (text.includes("{{")) continue;
      // BI4: la retraducerea unui paragraf schimbat nu mai există randarea cu marcaje, deci se caută orice valoare cunoscută.
      if (strict ? text.length >= 2 : /^\d+$/.test(text) ? text.length >= 6 : text.length >= 4) found.add(text);
    }
    return [...found].sort((a, b) => b.length - a.length);
  }
}

const blank = (text: string) => text === "" || text === "null" || text === "undefined";

type MarkOptions = { translate?: boolean; exact?: (value: unknown) => string; name?: boolean };

/** Valoarea goală trece neschimbată, ca randarea să pună aceeași linie de completat. */
function mark<T>(book: MarkerBook, value: T, options: MarkOptions = {}): T | string {
  if (value === null || value === undefined) return value;
  if (typeof value !== "string" && typeof value !== "number") return value;
  if (blank(String(value).trim())) return value;
  const exact = (options.exact ?? ((raw) => String(raw).trim()))(value);
  if (options.name) book.name(exact);
  return options.translate && hasLetter(exact) ? book.text(exact) : book.fixed(exact);
}

const PERSON_SKIP = new Set(["role", "docType", "contactId"]);
function markPerson(book: MarkerBook, person: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(person).map(([key, value]) =>
    [key, PERSON_SKIP.has(key) ? value : mark(book, value, { translate: key === "citizenship", name: key === "fullName" })]));
}
function markScalars<T extends object>(book: MarkerBook, values: T, translate: readonly string[], names: readonly string[] = []) {
  return Object.fromEntries(Object.entries(values).map(([key, value]) =>
    [key, mark(book, value, { translate: translate.includes(key), name: names.includes(key) })]));
}

export type MarkedText = { ro: string; marked: string };

export function markedRentalAgreement(values: RentalAgreementValues, book: MarkerBook): MarkedText {
  const marked = {
    ...markScalars(book, values, ["destination"]),
    landlord: markPerson(book, values.landlord),
    tenant: markPerson(book, values.tenant),
    ...(values.landlord2 ? { landlord2: markPerson(book, values.landlord2) } : {}),
    ...(values.tenant2 ? { tenant2: markPerson(book, values.tenant2) } : {}),
  } as RentalAgreementValues;
  return { ro: renderRentalAgreement(values), marked: renderRentalAgreement(marked) };
}

export function markedExclusiveRepresentation(input: ExclusiveRepresentationValues, book: MarkerBook): MarkedText {
  // CR2: marcajul ține comisionul așa cum se tipărește, ca textul românesc să se refacă exact din cel marcat.
  const commission = printedCommission(input.commission);
  const values: ExclusiveRepresentationValues = { ...input, commission, commissionIsSum: input.commissionIsSum ?? commissionIsSum(commission) };
  const marked = {
    ...markScalars(book, values, ["layout", "comfort", "negotiable", "legalRepresentativeTitle"], ["agencyLegalName", "legalRepresentative"]),
    beneficiary: markPerson(book, values.beneficiary),
    ...(values.beneficiary2 ? { beneficiary2: markPerson(book, values.beneficiary2) } : {}),
  } as ExclusiveRepresentationValues;
  return { ro: renderExclusiveRepresentation(values), marked: renderExclusiveRepresentation(marked) };
}

/** Variabilele de șablon fără date personale, care se traduc. */
const TRANSLATED_VARIABLES = new Set([
  "contract.calitate_client", "contract.tip_tranzactie", "proprietate.tip", "contract.scop_folosinta",
  "contract.durata_text", "contract.comision", "contract.moment_plata_comision", "agentie.functie",
]);
const translatedVariable = (key: string) => TRANSLATED_VARIABLES.has(key) || /\.(act_tip|cetatenie)$/.test(key);
const nameVariable = (key: string) => /\.(nume|denumire|denumire_legala|reprezentant)$/.test(key);

/** Tabelul de vizionare: antetul se traduce, celulele rândurilor sunt valori. */
function markTable(book: MarkerBook, table: string): string {
  return table.split("\n").map((line, index) => {
    if (index < 2 || !line.trim().startsWith("|")) return line;
    const cells = line.split("|");
    return cells.map((cell, position) => {
      if (position === 0 || position === cells.length - 1) return cell;
      const [, before = "", middle = "", after = ""] = cell.match(/^(\s*)(.*?)(\s*)$/s) ?? [];
      return blank(middle) || /^_+$/.test(middle) ? cell : `${before}${book.fixed(middle)}${after}`;
    }).join("|");
  }).join("\n");
}

function markVars(book: MarkerBook, vars: TemplateVars): TemplateVars {
  return Object.fromEntries(Object.entries(vars).map(([key, value]) => {
    if (key === "vizionare.tabel" && typeof value === "string") return [key, markTable(book, value)];
    return [key, mark(book, value, { translate: translatedVariable(key), name: nameVariable(key), exact: (raw) => String(raw) })];
  })) as TemplateVars;
}

/** Șabloanele `{{grup.cheie}}`, inclusiv cele modificate de agenție. */
export function markedTemplate(body: string, vars: TemplateVars, book: MarkerBook): MarkedText {
  return { ro: renderTemplate(body, vars), marked: renderTemplate(body, markVars(book, vars)) };
}

export function markedGdprNotice(body: string, vars: TemplateVars, book: MarkerBook): MarkedText {
  return { ro: renderGdprNotice(body, vars), marked: renderGdprNotice(body, markVars(book, vars)) };
}

/**
 * Înlocuiește cu marcaj orice valoare din contract apărută într-un text (în afara marcajelor
 * existente). Cu `ignoreCase`, forma găsită devine o valoare nouă, ca textul să se refacă exact.
 */
export function scrubPersonalValues(text: string, book: MarkerBook, ignoreCase: boolean, strict = false): string {
  const values = book.personalValues(strict);
  if (!values.length) return text;
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${values.map(escapeRegExp).join("|")})(?![\\p{L}\\p{N}])`, ignoreCase ? "giu" : "gu");
  const parts = text.split(/(\[\[[VT]\d+\]\])/);
  return parts.map((part, index) => (index % 2 === 1 ? part : part.replace(pattern, (found) => book.fixed(found)))).join("");
}

/** Pune la loc valorile; textele de tradus vin din `texts` (românești sau traduse). */
export function restoreMarkers(text: string, book: MarkerBook, texts: (marker: string) => string | undefined): string {
  const fixed = (value: string) => value.replace(/\[\[V\d+\]\]/g, (marker) => book.values.get(marker) ?? marker);
  return fixed(text.replace(/\[\[T\d+\]\]/g, (marker) => texts(marker) ?? marker));
}

export const restoreRomanian = (text: string, book: MarkerBook) => restoreMarkers(text, book, (marker) => book.texts.get(marker));
