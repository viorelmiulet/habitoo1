/**
 * BI4: corectarea traducerii unui contract ciornă, retraducerea paragrafelor schimbate și
 * bifa „Am verificat traducerea”. Modul pur; AI-ul vine prin `TranslationDeps`.
 * Mesajele nu conțin niciodată text sau valori din contract.
 */
import { isBilingualContract } from "./bilingual";
import { contractLanguage, type ContractLanguageCode } from "./languages";
import type { InventoryItem } from "./templates";
import {
  ContractTranslationError, isVocabularyText, lineValues, prevalenceClause, segmentDeviation, translateFixedTexts,
  translateLines, vocabularyTranslation, withinTimeLimit,
  type ContractTranslation, type TranslatedInventoryItem, type TranslatedParagraph, type TranslationDeps, type TranslationDeviation,
} from "./translation";
import { MarkerBook, restoreMarkers, scrubPersonalValues } from "./translation-markers";

const record = (data: unknown) => (data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : {});
const blank = (text: string) => text.trim() === "";
const hasLetter = (text: string) => /\p{L}/u.test(text);
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const occurrences = (text: string, value: string) =>
  (text.match(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(value)}(?![\\p{L}\\p{N}])`, "gu")) ?? []).length;

/* ------------------------------------------------------------------ */
/* Bifa „Am verificat traducerea”                                      */
/* ------------------------------------------------------------------ */

export type TranslationReview = { verifiedBy: string; verifiedByName: string; verifiedAt: string };

export function translationReview(data: unknown): TranslationReview | null {
  const raw = record(record(data)["translationReview"]);
  const { verifiedBy, verifiedByName, verifiedAt } = raw;
  return typeof verifiedBy === "string" && typeof verifiedByName === "string" && typeof verifiedAt === "string"
    ? { verifiedBy, verifiedByName, verifiedAt } : null;
}

export const TRANSLATION_NOT_VERIFIED =
  "Contractul este bilingv și traducerea nu a fost verificată. Bifează „Am verificat traducerea” înainte de a-l trimite la semnat.";

/** `null` = poate fi trimis la semnat. Contractele doar în română nu au bifă. */
export function signatureSendRefusal(data: unknown): string | null {
  return isBilingualContract(data) && !translationReview(data) ? TRANSLATION_NOT_VERIFIED : null;
}

/** Orice schimbare a textului sau a traducerii anulează bifa. */
export function withoutTranslationReview<T extends Record<string, unknown>>(data: T): T {
  const { translationReview: _dropped, ...rest } = data as T & { translationReview?: unknown };
  return rest as T;
}

/** `contracts.data` după o schimbare: traducerea nouă și, dacă textul sau traducerea s-au schimbat, fără bifă. */
export function contractDataAfter(data: unknown, translation: ContractTranslation, changed: boolean): Record<string, unknown> {
  const snapshot = record(data);
  return { ...(changed ? withoutTranslationReview(snapshot) : snapshot), translation };
}

/* ------------------------------------------------------------------ */
/* Corecturi făcute de agent                                           */
/* ------------------------------------------------------------------ */

export type CorrectionDeviation = TranslationDeviation | "values";
const CORRECTION_TEXT: Record<CorrectionDeviation, string> = {
  paragraphs: "paragraful nu mai există în contract",
  empty: "traducerea nu poate rămâne goală",
  markers: "un marcaj de valoare nu are ce căuta în text",
  numbers: "un număr diferă față de textul românesc",
  references: "o trimitere la un articol, punct sau capitol diferă față de textul românesc",
  structure: "forma paragrafului (rând nou, listă, tabel) diferă față de textul românesc",
  script: "sârba se scrie cu alfabet latin",
  values: "un nume, un act, o adresă sau altă valoare din contract lipsește sau a fost schimbată",
};

/**
 * Verifică o corectură față de paragraful românesc și de traducerea de până acum:
 * aceleași numere și trimiteri ca în română, aceleași valori din contract ca înainte.
 */
export function correctionDeviation(
  input: { ro: string; previous: string; next: string; values?: readonly string[] | undefined }, language: ContractLanguageCode,
): CorrectionDeviation | null {
  const { ro, previous, next } = input;
  if (next === previous) return null;
  if (/\[\[[VT]\d+\]\]/.test(next)) return "markers";
  const againstRomanian = segmentDeviation(ro, next, language);
  if (againstRomanian && againstRomanian !== "numbers" && againstRomanian !== "references") return againstRomanian;
  // O abatere deja acceptată la creare nu blochează corectura, dacă numerele rămân cele din traducere.
  if (againstRomanian && segmentDeviation(previous, next, language)) return againstRomanian;
  for (const value of input.values ?? []) {
    if (value.trim().length < 2 && !/\d/.test(value)) continue;
    if (occurrences(next, value.trim()) !== occurrences(previous, value.trim())) return "values";
  }
  return null;
}

export type TranslationCorrection =
  | { section: "body" | "gdprNotice"; index: number; translated: string }
  | { section: "inventory"; index: number; field: "name" | "notes"; translated: string };
export type CorrectionIssue = {
  section: "body" | "gdprNotice" | "inventory"; index: number; field?: "name" | "notes";
  deviation: CorrectionDeviation; message: string;
};

const issue = (correction: TranslationCorrection, deviation: CorrectionDeviation): CorrectionIssue => {
  const where = correction.section === "inventory"
    ? `Inventar, rândul ${correction.index + 1} (${correction.field === "name" ? "denumire" : "observații"})`
    : `${correction.section === "body" ? "Paragraful" : "Nota GDPR, paragraful"} ${correction.index + 1}`;
  return {
    section: correction.section, index: correction.index, ...(correction.section === "inventory" ? { field: correction.field } : {}),
    deviation, message: `${where}: ${CORRECTION_TEXT[deviation]}.`,
  };
};

const rebuild = (paragraphs: TranslatedParagraph[]) => ({
  ro: paragraphs.map((row) => row.ro).join("\n"), translated: paragraphs.map((row) => row.translated).join("\n"), paragraphs,
});

/** Aplică corecturile; cu cel puțin o abatere nu se schimbă nimic. */
export function applyTranslationCorrections(
  translation: ContractTranslation, corrections: readonly TranslationCorrection[],
): { translation: ContractTranslation; issues: CorrectionIssue[]; changed: number } {
  const { language } = translation;
  const body = translation.body.paragraphs.map((row) => ({ ...row }));
  const notice = translation.gdprNotice ? translation.gdprNotice.paragraphs.map((row) => ({ ...row })) : null;
  const items = translation.inventory ? translation.inventory.items.map((item) => ({ ...item })) : null;
  const issues: CorrectionIssue[] = [];
  let changed = 0;
  for (const correction of corrections) {
    const next = correction.translated.trim();
    if (correction.section === "inventory") {
      const item = items?.[correction.index];
      if (!item) { issues.push(issue(correction, "paragraphs")); continue; }
      const ro = item.source[correction.field];
      const previous = item[correction.field];
      if (next === previous) continue;
      const deviation = blank(ro) ? (blank(next) ? null : "structure" as const)
        : correctionDeviation({ ro, previous, next, values: item.values }, language);
      if (deviation) issues.push(issue(correction, deviation));
      else { item[correction.field] = next; changed += 1; }
      continue;
    }
    const rows = correction.section === "body" ? body : notice;
    const row = rows?.[correction.index];
    if (!row || blank(row.ro)) { issues.push(issue(correction, "paragraphs")); continue; }
    if (next === row.translated) continue;
    // Clauza de prevalență se poate corecta, dar rămâne ultimul paragraf.
    const deviation = correctionDeviation({ ro: row.ro, previous: row.translated, next, values: row.values }, language);
    if (deviation) issues.push(issue(correction, deviation));
    else { row.translated = next; changed += 1; }
  }
  if (issues.length) return { translation, issues, changed: 0 };
  return {
    translation: {
      ...translation, body: rebuild(body),
      gdprNotice: notice ? rebuild(notice) : translation.gdprNotice,
      inventory: items ? { items } : translation.inventory,
    },
    issues, changed,
  };
}

/* ------------------------------------------------------------------ */
/* Retraducerea a ceea ce s-a schimbat                                 */
/* ------------------------------------------------------------------ */

/** Valorile cunoscute ale contractului: cele notate la traducere și cele ale părților, agenției și imobilului. */
export type KnownValues = { values: readonly (string | null | undefined)[]; names: readonly (string | null | undefined)[] };

export function storedValues(translation: ContractTranslation): string[] {
  return [...new Set([
    ...translation.body.paragraphs.flatMap((row) => row.values ?? []),
    ...(translation.gdprNotice?.paragraphs ?? []).flatMap((row) => row.values ?? []),
    ...(translation.inventory?.items ?? []).flatMap((item) => item.values ?? []),
  ])];
}

function editBook(translation: ContractTranslation, known: KnownValues): MarkerBook {
  const book = new MarkerBook();
  const all = [...storedValues(translation), ...known.values, ...known.names]
    .flatMap((value) => (typeof value === "string" && value.trim() ? [value.trim()] : []));
  for (const value of [...new Set(all)].sort((a, b) => b.length - a.length)) book.fixed(value);
  for (const name of known.names) if (typeof name === "string") book.name(name);
  return book;
}

/** Traduce rânduri noi fără date personale în cerere și fără păstrare în tabel. */
async function translateFresh(lines: readonly string[], book: MarkerBook, language: ContractLanguageCode, deps: TranslationDeps) {
  const marked = lines.map((line) => scrubPersonalValues(line, book, true, true));
  const restore = (text: string) => restoreMarkers(text, book, () => undefined);
  if (marked.some((line, index) => restore(line) !== lines[index])) {
    throw new ContractTranslationError("internal", "Textul schimbat nu a putut fi pregătit pentru traducere. Nimic nu a fost salvat.");
  }
  const translated = await translateLines(marked, language, deps);
  return lines.map((line, index): TranslatedParagraph => {
    const values = lineValues(marked[index]!, book);
    return { ro: line, translated: restore(translated[index]!), ...(values.length ? { values } : {}) };
  });
}

/** Rândurile vechi regăsite în textul nou, în ordine (cel mai lung subșir comun). */
function keptRows(old: readonly TranslatedParagraph[], lines: readonly string[]): (TranslatedParagraph | null)[] {
  const out: (TranslatedParagraph | null)[] = lines.map(() => null);
  let start = 0;
  while (start < old.length && start < lines.length && old[start]!.ro === lines[start]) { out[start] = old[start]!; start += 1; }
  let endOld = old.length, endNew = lines.length;
  while (endOld > start && endNew > start && old[endOld - 1]!.ro === lines[endNew - 1]) { endOld -= 1; endNew -= 1; out[endNew] = old[endOld]!; }
  const rows = endOld - start, cols = endNew - start;
  if (!rows || !cols) return out;
  const table = Array.from({ length: rows + 1 }, () => new Uint16Array(cols + 1));
  for (let i = rows - 1; i >= 0; i -= 1) for (let j = cols - 1; j >= 0; j -= 1) {
    table[i]![j] = old[start + i]!.ro === lines[start + j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
  }
  for (let i = 0, j = 0; i < rows && j < cols;) {
    if (old[start + i]!.ro === lines[start + j]) { out[start + j] = old[start + i]!; i += 1; j += 1; }
    else if (table[i + 1]![j]! >= table[i]![j + 1]!) i += 1;
    else j += 1;
  }
  return out;
}

/** Textul unui contract bilingv se termină mereu cu clauza de prevalență. */
export function withPrevalenceClause(body: string, language: ContractLanguageCode): string {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  while (lines.length && blank(lines.at(-1)!)) lines.pop();
  const clause = prevalenceClause(language);
  if (lines.at(-1) !== clause) lines.push("", clause);
  return lines.join("\n");
}

export type BodyRetranslation = {
  body: string; translation: ContractTranslation; retranslated: number;
  /** Textul românesc diferă de cel tradus până acum (bifa de verificare se anulează). */
  changed: boolean;
};

/**
 * Textul românesc schimbat de agent: se retraduc numai rândurile schimbate; restul își
 * păstrează traducerea, inclusiv corecturile făcute de agent.
 */
export async function retranslateBody(
  input: { translation: ContractTranslation; body: string; known: KnownValues }, deps: TranslationDeps,
): Promise<BodyRetranslation> {
  const { translation } = input;
  const { language } = translation;
  const body = withPrevalenceClause(input.body, language);
  const lines = body.split("\n");
  const kept = keptRows(translation.body.paragraphs, lines);
  const missing = lines.flatMap((line, index) => (!kept[index] && hasLetter(line) ? [index] : []));
  const book = editBook(translation, input.known);
  const fresh = missing.length
    ? await withinTimeLimit(translateFresh(missing.map((index) => lines[index]!), book, language, deps), deps) : [];
  const freshByIndex = new Map(missing.map((index, position) => [index, fresh[position]!]));
  const paragraphs = lines.map((line, index) => kept[index] ?? freshByIndex.get(index) ?? { ro: line, translated: line });
  const changed = paragraphs.length !== translation.body.paragraphs.length
    || paragraphs.some((row, index) => row !== translation.body.paragraphs[index]);
  return { body, translation: { ...translation, body: rebuild(paragraphs) }, retranslated: missing.length, changed };
}

/** Inventarul schimbat: se retraduc numai textele noi; traducerile (și corecturile) celorlalte rămân. */
export async function retranslateInventory(
  input: { translation: ContractTranslation; items: readonly InventoryItem[]; known: KnownValues }, deps: TranslationDeps,
): Promise<{ translation: ContractTranslation; retranslated: number }> {
  const { translation } = input;
  const { language } = translation;
  const old = translation.inventory?.items ?? [];
  type Field = "name" | "condition" | "location" | "notes";
  const known = new Map<string, string>();
  for (const item of old) for (const field of ["name", "condition", "location", "notes"] as const) {
    const source = item.source[field];
    const translated = item[field];
    if (source && translated && !known.has(source)) known.set(source, translated);
  }
  const reused = (item: InventoryItem, index: number, field: Field): string | undefined => {
    const text = item[field] ?? "";
    const same = old[index];
    if (same && (same.source[field] ?? "") === text && (same[field] ?? "") !== "") return same[field];
    return known.get(text);
  };
  const wanted = new Set<string>();
  input.items.forEach((item, index) => {
    for (const field of ["name", "condition", "location", "notes"] as const) {
      const text = item[field] ?? "";
      if (hasLetter(text) && reused(item, index, field) === undefined) wanted.add(text);
    }
  });
  const book = editBook(translation, input.known);
  const fresh = new Map<string, TranslatedParagraph>();
  if (wanted.size) {
    await withinTimeLimit((async () => {
      const listed = [...wanted].filter(isVocabularyText);
      const free = [...wanted].filter((text) => !isVocabularyText(text));
      const [fixed, translated] = await Promise.all([
        listed.length ? translateFixedTexts(language, deps) : Promise.resolve(new Map<string, string>()),
        free.length ? translateFresh(free, book, language, deps) : Promise.resolve([] as TranslatedParagraph[]),
      ]);
      for (const text of listed) fresh.set(text, { ro: text, translated: vocabularyTranslation(fixed, text) ?? text });
      free.forEach((text, index) => fresh.set(text, translated[index]!));
    })(), deps);
  }
  const items = input.items.map((item, index): TranslatedInventoryItem => {
    const text = (field: Field) => {
      const source = item[field] ?? "";
      if (!hasLetter(source)) return source;
      return reused(item, index, field) ?? fresh.get(source)?.translated ?? source;
    };
    const values = [...new Set((["name", "location", "notes"] as const).flatMap((field) => {
      const source = item[field] ?? "";
      const same = old[index];
      return fresh.get(source)?.values ?? (same && (same.source[field] ?? "") === source ? same.values ?? [] : []);
    }))];
    return {
      name: text("name"), quantity: item.quantity, condition: text("condition"),
      ...(item.location ? { location: text("location") } : {}), notes: item.notes.trim() ? text("notes") : "",
      source: { name: item.name, condition: item.condition, ...(item.location ? { location: item.location } : {}), notes: item.notes },
      ...(values.length ? { values } : {}),
    };
  });
  return { translation: { ...translation, inventory: { items } }, retranslated: wanted.size };
}

export const languageLabel = (code: string | null | undefined) => {
  const language = contractLanguage(code);
  return language ? `Română + ${language.name.toLowerCase()}` : null;
};
