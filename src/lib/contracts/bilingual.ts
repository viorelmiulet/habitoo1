/**
 * BI3: citirea traducerii salvate pe contract (`contracts.data.translation`) pentru PDF-ul
 * pe două coloane. Modul pur. Coloana românească este mereu textul salvat al contractului;
 * traducerea se acceptă numai dacă îi corespunde rând cu rând. Un contract marcat bilingv
 * fără traducere validă dă eroare, niciodată un PDF doar în română.
 * Mesajele de eroare nu conțin text sau valori din contract.
 */
import { z } from "zod";
import { isContractLanguageCode, type ContractLanguageCode } from "./languages";
import type { InventoryItem } from "./templates";
import {
  CONTRACT_DOCUMENT_TEXTS, fillDocumentText, prevalenceClause,
  type TranslatedInventoryItem, type TranslatedParagraph,
} from "./translation";

export type ContractBilingualReason = "missing" | "invalid" | "language" | "labels" | "body" | "notice" | "inventory";

export class ContractBilingualError extends Error {
  constructor(readonly reason: ContractBilingualReason) {
    super("Contractul este bilingv, dar traducerea lui lipsește sau nu mai corespunde textului contractului. PDF-ul nu a fost generat; traducerea trebuie refăcută.");
    this.name = "ContractBilingualError";
  }
}

/** Ce primește generatorul PDF pentru un contract bilingv. */
export type ContractPdfTranslation = {
  language: ContractLanguageCode;
  /** Perechile textului, în ordinea rândurilor; ultima este clauza de prevalență. */
  body: TranslatedParagraph[];
  gdprNotice: TranslatedParagraph[] | null;
  inventory: { items: TranslatedInventoryItem[] } | null;
  labels: Record<string, string>;
  /** Titlul și subtitlul documentului în a doua limbă, când nu vin din textele fixe. */
  title?: string | null;
  subtitle?: string | null;
};

const paragraph = z.object({ ro: z.string(), translated: z.string() });
const translatedText = z.object({ paragraphs: z.array(paragraph).min(1).max(5000) });
const inventorySource = z.object({ name: z.string(), condition: z.string(), location: z.string().optional(), notes: z.string() });
const storedTranslation = z.object({
  language: z.string(),
  promptVersion: z.number().int().positive(),
  body: translatedText,
  gdprNotice: translatedText.nullish(),
  inventory: z.object({
    items: z.array(z.object({
      name: z.string(), quantity: z.number(), condition: z.string(), location: z.string().optional(), notes: z.string(),
      source: inventorySource,
    })).max(100),
  }).nullish(),
  labels: z.record(z.string(), z.string()),
});

const NUMBER_PLACEHOLDER = /\{\{contract\.(serie_numar|serie|numar_intern|numar)\}\}/g;
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const lines = (text: string) => text.replace(/\r\n/g, "\n").split("\n");
const blank = (text: string) => text.trim() === "";
function withoutTrailingBlanks<T>(list: T[], text: (item: T) => string): T[] {
  let end = list.length;
  while (end > 0 && blank(text(list[end - 1]!))) end -= 1;
  return list.slice(0, end);
}

/** „seria CM nr. 150” în a doua limbă, din textele fixe traduse. */
export function translatedPrintedNumber(printed: string, labels: Record<string, string>): string {
  const both = /^seria (.+) nr\. (\d+)$/.exec(printed.trim());
  if (both) return fillDocumentText(labels["number.series"] ?? "", both[1]!, both[2]!);
  const plain = /^nr\. (\d+)$/.exec(printed.trim());
  if (plain) return fillDocumentText(labels["number.plain"] ?? "", plain[1]!);
  return printed;
}

/**
 * Potrivește un rând tradus la creare cu rândul salvat acum. Numărul contractului intră în
 * text după creare, deci locurile lui (`{{contract.numar}}` etc.) acceptă orice valoare,
 * care se pune apoi și în rândul tradus.
 */
function alignLine(source: TranslatedParagraph, actual: string, labels: Record<string, string>): TranslatedParagraph | null {
  if (source.ro === actual) return source;
  if (!source.ro.includes("{{contract.")) return null;
  const parts = source.ro.split(NUMBER_PLACEHOLDER);
  const names: string[] = [];
  const pattern = parts.map((part, index) => (index % 2 === 1 ? (names.push(part), "(.*?)") : escapeRegExp(part))).join("");
  const match = new RegExp(`^${pattern}$`, "s").exec(actual);
  if (!match) return null;
  const found = new Map<string, string>();
  names.forEach((name, index) => { if (!found.has(name)) found.set(name, match[index + 1] ?? ""); });
  const translated = source.translated.replace(NUMBER_PLACEHOLDER, (all, name: string) => {
    const value = found.get(name);
    if (value === undefined) return all;
    return name === "serie_numar" ? translatedPrintedNumber(value, labels) : value;
  });
  return { ro: actual, translated };
}

function alignText(source: TranslatedParagraph[], actual: string[], labels: Record<string, string>): TranslatedParagraph[] | null {
  const wanted = withoutTrailingBlanks(actual, (line) => line);
  const given = withoutTrailingBlanks(source, (row) => row.ro);
  if (wanted.length !== given.length) return null;
  const out: TranslatedParagraph[] = [];
  for (const [index, row] of given.entries()) {
    const aligned = alignLine(row, wanted[index]!, labels);
    if (!aligned) return null;
    if (!blank(aligned.ro) && blank(aligned.translated)) return null;
    out.push(aligned);
  }
  return out;
}

export type ContractBilingualInput = {
  /** `contracts.data` */
  data: unknown;
  /** `contracts.body`, cu numărul tipărit deja pus de baza de date. */
  body: string;
  /** Nota GDPR care se atașează acestui PDF, sau `null`. */
  gdprBody: string | null;
  /** Inventarul care se tipărește, sau `null`. */
  inventoryItems: readonly InventoryItem[] | null;
};

/**
 * `null` = contract doar în română. Contractul este bilingv când `data.secondLanguage` sau
 * `data.translation` există; atunci traducerea trebuie să fie întreagă și la zi.
 */
export function contractBilingual(input: ContractBilingualInput): ContractPdfTranslation | null {
  const data = input.data && typeof input.data === "object" && !Array.isArray(input.data) ? input.data as Record<string, unknown> : {};
  const marked = data["secondLanguage"];
  const raw = data["translation"];
  const isMarked = marked !== undefined && marked !== null && marked !== "";
  if (!isMarked && (raw === undefined || raw === null)) return null;
  if (raw === undefined || raw === null) throw new ContractBilingualError("missing");
  const parsed = storedTranslation.safeParse(raw);
  if (!parsed.success) throw new ContractBilingualError("invalid");
  const stored = parsed.data;
  const language = stored.language;
  if (!isContractLanguageCode(language) || (isMarked && marked !== language)) throw new ContractBilingualError("language");
  const labels = stored.labels;
  if (Object.keys(CONTRACT_DOCUMENT_TEXTS).some((key) => blank(labels[key] ?? ""))) throw new ContractBilingualError("labels");

  /* Textul: rândurile contractului salvat, apoi clauza de prevalență. */
  const rows = withoutTrailingBlanks(stored.body.paragraphs, (row) => row.ro);
  const clause = rows.at(-1);
  if (!clause || clause.ro !== prevalenceClause(language) || blank(clause.translated)) throw new ContractBilingualError("body");
  const body = alignText(rows.slice(0, -1), lines(input.body), labels);
  if (!body || !body.length) throw new ContractBilingualError("body");

  let gdprNotice: TranslatedParagraph[] | null = null;
  if (input.gdprBody !== null) {
    gdprNotice = stored.gdprNotice ? alignText(stored.gdprNotice.paragraphs, lines(input.gdprBody), labels) : null;
    if (!gdprNotice || !gdprNotice.length) throw new ContractBilingualError("notice");
  }

  let inventory: ContractPdfTranslation["inventory"] = null;
  if (input.inventoryItems) {
    const items = stored.inventory?.items;
    const current = input.inventoryItems;
    const same = items && items.length === current.length && items.every((item, index) => {
      const now = current[index]!;
      return item.quantity === now.quantity && item.source.name === now.name && item.source.condition === now.condition
        && item.source.notes === now.notes && (item.source.location ?? "") === (now.location ?? "");
    });
    if (!items || !same) throw new ContractBilingualError("inventory");
    inventory = { items };
  }

  return { language, body: [...body, { ro: "", translated: "" }, clause], gdprNotice, inventory, labels };
}

/** Subtitlul documentului în a doua limbă: numărul tipărit și data, sau tipul și data generării. */
export function translatedSubtitle(
  labels: Record<string, string>,
  input: { kind: string; printedNumber: string; signingDate: string } | { kind: string; generatedOn: string },
): string {
  if ("printedNumber" in input) return `${translatedPrintedNumber(input.printedNumber, labels)} / ${input.signingDate}`;
  return [labels[`title.${input.kind}`], fillDocumentText(labels["generatedAt"] ?? "", input.generatedOn)].filter(Boolean).join(" · ");
}
