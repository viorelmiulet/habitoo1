/**
 * BI2: traducerea întregului contract în a doua limbă, fără date personale trimise la AI.
 * Modul pur: AI-ul, tabelul de traduceri și amprenta vin prin `TranslationDeps`.
 *
 * Documentul se traduce pe părți: textele fixe ale documentului (aceleași pentru toate
 * contractele), textul contractului și nota GDPR (păstrate după amprenta textului cu marcaje)
 * și textele scrise liber de agent (traduse de fiecare dată, niciodată păstrate).
 */
import { documentLabels } from "./c3-fields";
import { GDPR_RECEIPT_LINE } from "./gdpr-notice";
import { INVENTORY_PDF_LABELS } from "./inventory";
import { contractLanguage, type ContractLanguageCode } from "./languages";
import {
  CONTRACT_KINDS, DEFAULT_INVENTORY_ITEMS, INVENTORY_CONDITIONS, contractKindLabels, partyRoleLabels,
  type InventoryItem,
} from "./templates";
import {
  MARKER_PATTERN, MarkerBook, restoreMarkers, restoreRomanian, scrubPersonalValues, type MarkedText,
} from "./translation-markers";
import { propertyTypeLabels } from "@/lib/labels";

/** Se schimbă la orice modificare a instrucțiunii: traducerile păstrate cu versiunea veche nu se mai folosesc. */
export const TRANSLATION_PROMPT_VERSION = 1;

export function prevalenceClause(language: ContractLanguageCode): string {
  const name = contractLanguage(language)!.name.toLowerCase();
  return `Prezentul contract a fost întocmit în limba română și în limba ${name}. În caz de neconcordanță între cele două versiuni, prevalează versiunea în limba română.`;
}

/** Textele fixe ale documentului; `[[V1]]`, `[[V2]]` sunt locurile valorilor (adresă, dată, număr). */
export const CONTRACT_DOCUMENT_TEXTS = {
  "title.rent_agreement": "CONTRACT DE INCHIRIERE",
  "title.exclusive_representation": "CONTRACT DE REPREZENTARE EXCLUSIVA",
  ...Object.fromEntries(CONTRACT_KINDS.filter((kind) => kind !== "rent_agreement" && kind !== "exclusive_representation")
    .map((kind) => [`title.${kind}`, contractKindLabels[kind]!])),
  ...Object.fromEntries(Object.entries(partyRoleLabels).map(([role, label]) => [`role.${role}`, label])),
  "role.provider": "PRESTATOR",
  "role.beneficiary": "BENEFICIAR",
  "role.landlord.signature": "PROPRIETAR",
  "role.tenant.signature": "CHIRIAS",
  signedElectronically: "(Semnat electronic)",
  signatures: "SEMNĂTURI",
  signature: "Semnătura",
  signedProof: "Semnat electronic olograf la [[V1]]",
  signedIp: "IP [[V1]]",
  page: "Pagina [[V1]] din [[V2]]",
  // BI3: numărul tipărit al contractului și subtitlul documentului.
  "number.series": "seria [[V1]] nr. [[V2]]",
  "number.plain": "nr. [[V1]]",
  generatedAt: "generat la [[V1]]",
  inventoryTitle: "ANEXA 1 - INVENTAR IMOBIL",
  inventoryIntro: "Inventar al bunurilor aflate in imobilul situat in [[V1]], predate de proprietar chiriasului la data inceperii contractului de inchiriere.",
  ...Object.fromEntries(INVENTORY_PDF_LABELS.map((label) => [`inventoryColumn.${label}`, label])),
  inventoryTotal: "Total articole inventariate: [[V1]]",
  inventoryClosing: "Prezentul inventar a fost intocmit in 2 (doua) exemplare, cate unul pentru fiecare parte, si face parte integranta din contractul de inchiriere.",
  gdprReceipt: GDPR_RECEIPT_LINE,
} as Record<string, string>;

/** Valorile din liste fixe: se traduc o singură dată pe limbă, odată cu textele documentului. */
export const CONTRACT_VOCABULARY: readonly string[] = [...new Set([
  "vânzător", "cumpărător", "proprietar care închiriază", "chiriaș", "vânzare", "închiriere",
  ...Object.values(documentLabels), ...Object.values(propertyTypeLabels), "DA", "NU",
  ...INVENTORY_CONDITIONS, ...DEFAULT_INVENTORY_ITEMS.map((item) => item.name), "română",
])];
const vocabularyKey = (text: string) => `vocab.${text.trim().toLocaleLowerCase("ro")}`;
const VOCABULARY_KEYS = new Set(CONTRACT_VOCABULARY.map(vocabularyKey));
const FIXED_ENTRIES: [string, string][] = [
  ...Object.entries(CONTRACT_DOCUMENT_TEXTS),
  ...[...new Map(CONTRACT_VOCABULARY.map((text) => [vocabularyKey(text), text])).entries()],
];

export type TranslationDeviation = "paragraphs" | "empty" | "markers" | "numbers" | "references" | "structure" | "script";
const DEVIATION_TEXT: Record<TranslationDeviation, string> = {
  paragraphs: "numărul sau ordinea paragrafelor diferă",
  empty: "un paragraf a rămas netradus",
  markers: "o valoare din contract lipsește sau apare de alt număr de ori",
  numbers: "un număr diferă față de textul românesc",
  references: "o trimitere la un articol, punct sau capitol diferă",
  structure: "forma unui paragraf (listă, tabel) diferă",
  script: "textul nu este scris cu alfabetul cerut",
};

/** Mesajele nu conțin niciodată text sau valori din contract. */
export class ContractTranslationError extends Error {
  constructor(readonly code: "deviation" | "unavailable" | "internal", message: string, readonly deviation?: TranslationDeviation) {
    super(message);
    this.name = "ContractTranslationError";
  }
}

const withoutMarkers = (text: string) => text.replace(MARKER_PATTERN, " ");
const sorted = (list: string[]) => [...list].sort().join("\u0001");
const markersOf = (text: string) => sorted(text.match(MARKER_PATTERN) ?? []);
/** CR1: virgula și punctul dintr-un număr se socotesc la fel („2,5” = „2.5”, „1.500” = „1,500”); cifrele rămân obligatorii. */
const numbersOf = (text: string) => sorted((withoutMarkers(text).match(/\d+(?:[.,/]\d+)*/g) ?? []).map((found) => found.replace(/,/g, ".")));
/** Miile despărțite prin spațiu („1 500”), cum se scriu în unele limbi, citite ca un singur număr. */
const groupedNumbersOf = (text: string) => numbersOf(withoutMarkers(text)
  .replace(/(?<![\d.,/])\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?!\d)/g, (found) => found.replace(/[ \u00a0\u202f]/g, ".")));
const sameNumbers = (source: string, translated: string) =>
  numbersOf(source) === numbersOf(translated) || groupedNumbersOf(source) === groupedNumbersOf(translated);

/**
 * Litere de punct („lit. b)”, „a)”, „lit. (b)”). CR1: litera din paranteza lipită de un cuvânt
 * („Domnul(a)”, „owner(s)”) este o formă a cuvântului, nu o trimitere.
 */
const lettersOf = (text: string) => sorted(withoutMarkers(text).match(/(?<![\p{L}\p{N}])(?<!\p{L}\()[a-z]\)/gu) ?? []);
/** Numerale romane de capitol („cap. III”), de la două litere în sus. */
const romansOf = (text: string) => withoutMarkers(text).match(/(?<![\p{L}\p{N}])(?=[IVX]{2,})X{0,3}(?:IX|IV|V?I{0,3})(?![\p{L}\p{N}])/gu) ?? [];
/**
 * CR1: cuvinte obișnuite care, scrise cu majuscule, arată ca un numeral roman („VI” = „noi” sau „vă”, „XI” = „ce”).
 * Traducerea poate avea mai multe decât textul românesc, niciodată mai puține.
 */
const ROMAN_LOOKING_WORDS: Partial<Record<ContractLanguageCode, readonly string[]>> = {
  da: ["VI"], no: ["VI"], sv: ["VI"], it: ["VI"], mt: ["XI"],
};
function sameRomans(source: string, translated: string, language: ContractLanguageCode): boolean {
  const words = ROMAN_LOOKING_WORDS[language] ?? [];
  const tally = (list: string[]) => list.reduce((map, numeral) => map.set(numeral, (map.get(numeral) ?? 0) + 1), new Map<string, number>());
  const [wanted, found] = [tally(romansOf(source)), tally(romansOf(translated))];
  for (const numeral of new Set([...wanted.keys(), ...found.keys()])) {
    const [a, b] = [wanted.get(numeral) ?? 0, found.get(numeral) ?? 0];
    if (words.includes(numeral) ? b < a : a !== b) return false;
  }
  return true;
}
const count = (text: string, needle: string) => text.split(needle).length - 1;

/** Verificarea unui paragraf tradus, fără AI. `null` = corespunde. */
export function segmentDeviation(source: string, translated: unknown, language: ContractLanguageCode): TranslationDeviation | null {
  if (typeof translated !== "string" || withoutMarkers(translated).trim() === "") return "empty";
  if (markersOf(source) !== markersOf(translated)) return "markers";
  if (!sameNumbers(source, translated)) return "numbers";
  if (lettersOf(source) !== lettersOf(translated) || !sameRomans(source, translated, language)) return "references";
  if (count(source, "\n") !== count(translated, "\n") || count(source, "|") !== count(translated, "|")
    || source.startsWith("• ") !== translated.startsWith("• ")) return "structure";
  if (language === "sr" && /[\u0400-\u04ff]/.test(translated)) return "script";
  return null;
}

/** Verifică răspunsul întreg: aceleași paragrafe, în aceeași ordine, fiecare corespunzător. */
export function translationDeviation(
  sources: readonly string[], translated: unknown, language: ContractLanguageCode,
): { deviation: TranslationDeviation; paragraph: number } | null {
  if (!Array.isArray(translated) || translated.length !== sources.length) return { deviation: "paragraphs", paragraph: 0 };
  for (const [index, source] of sources.entries()) {
    const deviation = segmentDeviation(source, translated[index], language);
    if (deviation) return { deviation, paragraph: index + 1 };
  }
  return null;
}

export function translationSystemPrompt(language: ContractLanguageCode): string {
  const target = contractLanguage(language)!;
  return [
    `You are a legal translator. Translate the paragraphs of a Romanian contract into ${target.nativeName} (language code "${language}").`,
    "Rules:",
    "1. Faithful legal translation of every paragraph, complete and literal in meaning. Add nothing, omit nothing, summarize nothing, explain nothing.",
    "2. Do not adapt the contract to the law of any other country. The contract is governed by Romanian law; keep references to Romanian laws recognizable (for example Codul civil → the Romanian Civil Code, Legea nr. 129/2019 → Law no. 129/2019) and never replace them with foreign equivalents.",
    "3. Tokens of the form [[V1]] or [[T1]] stand for values that are filled in later. Copy each token exactly, the same number of times, in the fitting place. Never translate, alter, merge or drop a token.",
    "4. Keep every number as digits, exactly as written, including article, paragraph and law numbers, and keep enumeration letters such as a), b) and Roman numerals such as III unchanged, in Latin letters.",
    "5. Keep the form of each paragraph: a leading bullet \"• \", table bars \"|\" and blank-line fill-ins like __________ stay as they are.",
    "6. Romanian text may be written without diacritics; translate it normally.",
    language === "sr" ? "7. Write Serbian in the Latin alphabet (latinica), never in Cyrillic." : "",
    "Input: a JSON object whose keys are paragraph numbers and whose values are Romanian paragraphs.",
    "Output: only a JSON object with exactly the same keys, each value being the translation of that paragraph. No comments, no code fences.",
  ].filter(Boolean).join("\n");
}

/** CR1: motivul respingerii, spus modelului la reluare; fără text sau valori din contract. */
const REASON_FOR_MODEL: Record<TranslationDeviation, string> = {
  paragraphs: "the paragraph was missing from the answer",
  empty: "the paragraph was left empty or untranslated",
  markers: "a [[V#]] or [[T#]] token was missing, altered or repeated a different number of times",
  numbers: "a number written with digits was missing, changed or spelled out in words",
  references: "an enumeration letter such as a) or a Roman numeral such as III was missing, changed or written in another alphabet",
  structure: "the leading bullet, the table bars or the line breaks of the paragraph changed",
  script: "the text was not written in the Latin alphabet",
};
/** Instrucțiunea reluării: aceeași ca la prima încercare, plus motivul fiecărui paragraf respins. */
export function translationCorrectionPrompt(language: ContractLanguageCode, reasons: ReadonlyMap<number, TranslationDeviation>): string {
  return [
    translationSystemPrompt(language),
    "Correction round: an automatic check rejected your previous translation of the paragraphs below. Reason for each paragraph number:",
    ...[...reasons].map(([paragraph, deviation]) => `${paragraph}: ${REASON_FOR_MODEL[deviation]}`),
    "Translate only these paragraphs again, in full, following every rule above and fixing the stated problem. Answer with exactly the same keys.",
  ].join("\n");
}

export type TranslationAiRequest = { system: string; user: string; language: ContractLanguageCode };
/** BI4: limita de timp a unei traduceri întregi (toate părțile, cerute în paralel). */
export const TRANSLATION_TIME_LIMIT_MS = 90_000;
export type TranslationDeps = {
  /** Doar pentru teste: altă limită de timp decât `TRANSLATION_TIME_LIMIT_MS`. */
  timeLimitMs?: number;
  /** Întoarce textul brut al răspunsului; aruncă dacă AI-ul nu este disponibil. */
  ai(request: TranslationAiRequest): Promise<string>;
  hash(text: string): Promise<string>;
  cacheGet(key: { hash: string; language: ContractLanguageCode; promptVersion: number }): Promise<string[] | null>;
  cachePut(key: { hash: string; language: ContractLanguageCode; promptVersion: number }, segments: string[]): Promise<void>;
};

function parseAnswer(raw: string, keys: readonly string[]): unknown[] | null {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return null; }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  if (Object.keys(record).length !== keys.length) return null;
  return keys.map((key) => record[key]);
}

/** Traduce o parte a documentului; liniile fără litere (goale, separatoare) se copiază. */
async function translateUnit(
  lines: readonly string[], language: ContractLanguageCode, deps: TranslationDeps, keep: boolean,
): Promise<string[]> {
  const positions = lines.flatMap((line, index) => (/\p{L}/u.test(withoutMarkers(line)) ? [index] : []));
  // Marcajele se renumerotează în ordinea apariției: același text dă aceeași amprentă,
  // oricare ar fi ordinea în care au fost înregistrate valorile contractului.
  const canonical = new Map<string, string>();
  const original = new Map<string, string>();
  const counters = { V: 0, T: 0 };
  const sources = positions.map((index) => lines[index]!.replace(MARKER_PATTERN, (marker) => {
    let renamed = canonical.get(marker);
    if (!renamed) {
      const type = marker[2] as "V" | "T";
      renamed = `[[${type}${(counters[type] += 1)}]]`;
      canonical.set(marker, renamed);
      original.set(renamed, marker);
    }
    return renamed;
  }));
  const place = (translated: string[]) => {
    const out = [...lines];
    positions.forEach((position, index) => {
      out[position] = translated[index]!.replace(MARKER_PATTERN, (marker) => original.get(marker) ?? marker);
    });
    return out;
  };
  if (!sources.length) return [...lines];
  const key = { hash: await deps.hash(JSON.stringify(sources)), language, promptVersion: TRANSLATION_PROMPT_VERSION };
  if (keep) {
    const cached = await deps.cacheGet(key).catch(() => null);
    if (cached && !translationDeviation(sources, cached, language)) return place(cached);
  }
  let last: { deviation: TranslationDeviation; paragraph: number } | null = null;
  const accepted = new Map<number, string>();
  let pending = sources.map((_source, index) => index);
  let system = translationSystemPrompt(language);
  // O încercare și o singură reluare. CR1: când verificarea respinge doar câteva paragrafe, reluarea le cere
  // numai pe acelea, cu motivul spus modelului; paragrafele primite rămân.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const keys = pending.map((index) => String(index + 1));
    const request: TranslationAiRequest = {
      system, language, user: JSON.stringify(Object.fromEntries(pending.map((index) => [String(index + 1), sources[index]!]))),
    };
    const answer = parseAnswer(await deps.ai(request), keys);
    if (!answer) { last = { deviation: "paragraphs", paragraph: 0 }; continue; }
    const rejected = new Map<number, TranslationDeviation>();
    pending.forEach((index, position) => {
      const deviation = segmentDeviation(sources[index]!, answer[position], language);
      if (deviation) rejected.set(index + 1, deviation);
      else accepted.set(index, answer[position] as string);
    });
    if (!rejected.size) {
      const translated = sources.map((_source, index) => accepted.get(index)!);
      if (keep) await deps.cachePut(key, translated).catch(() => undefined);
      return place(translated);
    }
    const [paragraph, deviation] = [...rejected][0]!;
    last = { deviation, paragraph };
    pending = [...rejected.keys()].map((number) => number - 1);
    system = translationCorrectionPrompt(language, rejected);
  }
  const name = contractLanguage(language)!.name.toLowerCase();
  const where = last!.paragraph ? ` (paragraful ${last!.paragraph})` : "";
  throw new ContractTranslationError(
    "deviation",
    `Traducerea în limba ${name} nu a trecut verificarea: ${DEVIATION_TEXT[last!.deviation]}${where}. Contractul nu a fost tradus; încearcă din nou sau creează contractul doar în română.`,
    last!.deviation,
  );
}

/**
 * BI4: `values` sunt valorile din contract (nume, acte, adrese, numere) din acest paragraf;
 * rămân pe contract, lângă text, și spun ce nu are voie să dispară la o corectură.
 */
export type TranslatedParagraph = { ro: string; translated: string; values?: string[] };
export type TranslatedText = { ro: string; translated: string; paragraphs: TranslatedParagraph[] };
export type TranslatedInventoryItem = {
  name: string; quantity: number; condition: string; location?: string; notes: string;
  /** BI3: textele românești traduse, ca PDF-ul să recunoască un inventar schimbat după traducere. */
  source: { name: string; condition: string; location?: string; notes: string };
  /** BI4: valorile din contract apărute în textele scrise liber ale obiectului. */
  values?: string[];
};
export type ContractTranslation = {
  language: ContractLanguageCode;
  promptVersion: number;
  body: TranslatedText;
  gdprNotice: TranslatedText | null;
  inventory: { items: TranslatedInventoryItem[] } | null;
  /** Textele fixe ale documentului, după cheile din `CONTRACT_DOCUMENT_TEXTS`. */
  labels: Record<string, string>;
};

/** Pune valorile într-un text fix tradus: `fillDocumentText(labels.page, "1", "3")`. */
export function fillDocumentText(text: string, ...values: string[]): string {
  return text.replace(/\[\[V(\d+)\]\]/g, (marker, index: string) => values[Number(index) - 1] ?? marker);
}

/** BI4: traduce rânduri fără păstrare în tabel (texte scrise sau schimbate de agent). */
export const translateLines = (lines: readonly string[], language: ContractLanguageCode, deps: TranslationDeps) =>
  translateUnit(lines, language, deps, false);

/** Textele fixe și valorile din liste, după cheie; vin din tabelul de traduceri când există. */
export async function translateFixedTexts(language: ContractLanguageCode, deps: TranslationDeps): Promise<Map<string, string>> {
  const fixed = await translateUnit(FIXED_ENTRIES.map(([, text]) => text), language, deps, true);
  return new Map(FIXED_ENTRIES.map(([key], index) => [key, fixed[index]!]));
}
export const vocabularyTranslation = (fixed: Map<string, string>, text: string) => fixed.get(vocabularyKey(text));
export const isVocabularyText = (text: string) => VOCABULARY_KEYS.has(vocabularyKey(text));

/** Oprește traducerea la limita de timp, cu un mesaj fără text din contract. */
export async function withinTimeLimit<T>(work: Promise<T>, deps: Pick<TranslationDeps, "timeLimitMs">): Promise<T> {
  const limit = deps.timeLimitMs ?? TRANSLATION_TIME_LIMIT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new ContractTranslationError(
      "unavailable",
      `Traducerea a durat mai mult de ${Math.round(limit / 1000)} de secunde și a fost oprită. Nimic nu a fost salvat; încearcă din nou.`,
    )), limit);
  });
  work.catch(() => undefined);
  try { return await Promise.race([work, expired]); } finally { clearTimeout(timer); }
}

/** Valorile din contract dintr-un rând cu marcaje, inclusiv cele din textele libere pe care le cuprinde. */
export function lineValues(line: string, book: MarkerBook): string[] {
  const found = new Set<string>();
  const collect = (text: string) => { for (const marker of text.match(/\[\[V\d+\]\]/g) ?? []) { const value = book.values.get(marker); if (value) found.add(value); } };
  collect(line);
  for (const marker of line.match(/\[\[T\d+\]\]/g) ?? []) {
    const text = book.texts.get(marker);
    if (text) collect(scrubPersonalValues(text, book, true));
  }
  return [...found];
}

export type ContractTranslationInput = {
  language: ContractLanguageCode;
  /** Registrul de marcaje folosit la randarea textelor de mai jos. */
  book: MarkerBook;
  body: MarkedText;
  gdprNotice?: MarkedText | null;
  inventory?: { items: readonly InventoryItem[] } | null;
};

export async function translateContractDocument(input: ContractTranslationInput, deps: TranslationDeps): Promise<ContractTranslation> {
  const { language, book } = input;
  if (!contractLanguage(language)) throw new ContractTranslationError("internal", "Limba aleasă nu este disponibilă pentru contracte.");
  const internal = () => new ContractTranslationError("internal", "Textul contractului nu a putut fi pregătit pentru traducere. Contractul nu a fost tradus.");

  const prepare = (text: MarkedText, clause: string | null) => {
    if (restoreRomanian(text.marked, book) !== text.ro) throw internal();
    const scrubbed = scrubPersonalValues(text.marked, book, false);
    if (restoreRomanian(scrubbed, book) !== text.ro) throw internal();
    return clause ? `${scrubbed}\n\n${clause}`.split("\n") : scrubbed.split("\n");
  };
  const bodyLines = prepare(input.body, prevalenceClause(language));
  const noticeLines = input.gdprNotice ? prepare(input.gdprNotice, null) : null;

  /* Textele de tradus care nu vin din șablon: din liste fixe sau scrise liber. */
  const inventoryTexts = (input.inventory?.items ?? []).flatMap((item) => [item.name, item.condition, item.location ?? "", item.notes]);
  const loose = [...new Set([...book.texts.values(), ...inventoryTexts].map((text) => text.trim()).filter((text) => /\p{L}/u.test(text)))];
  const free = loose.filter((text) => !VOCABULARY_KEYS.has(vocabularyKey(text)));
  const freeSources = free.map((text) => scrubPersonalValues(text, book, true));

  // BI4: părțile se cer în paralel, cu o singură limită de timp. Textele scrise liber nu se păstrează niciodată.
  const [fixedByKey, bodyTranslated, noticeTranslated, freeTranslated] = await withinTimeLimit(Promise.all([
    translateFixedTexts(language, deps),
    translateUnit(bodyLines, language, deps, true),
    noticeLines ? translateUnit(noticeLines, language, deps, true) : Promise.resolve(null),
    freeSources.length ? translateUnit(freeSources, language, deps, false) : Promise.resolve([] as string[]),
  ]), deps);
  const freeByText = new Map(free.map((text, index) => [text, freeTranslated[index]!]));

  const translateLoose = (text: string) => {
    const trimmed = text.trim();
    return fixedByKey.get(vocabularyKey(trimmed)) ?? freeByText.get(trimmed) ?? text;
  };
  const finish = (line: string) => restoreMarkers(line, book, (marker) => {
    const text = book.texts.get(marker);
    return text === undefined ? undefined : translateLoose(text);
  });
  const pair = (lines: string[], translated: string[]): TranslatedText => {
    const paragraphs = lines.map((line, index) => {
      const values = lineValues(line, book);
      return { ro: restoreRomanian(line, book), translated: finish(translated[index]!), ...(values.length ? { values } : {}) };
    });
    return {
      ro: paragraphs.map((paragraph) => paragraph.ro).join("\n"),
      translated: paragraphs.map((paragraph) => paragraph.translated).join("\n"),
      paragraphs,
    };
  };

  return {
    language,
    promptVersion: TRANSLATION_PROMPT_VERSION,
    body: pair(bodyLines, bodyTranslated),
    gdprNotice: noticeLines && noticeTranslated ? pair(noticeLines, noticeTranslated) : null,
    inventory: input.inventory
      ? {
          items: input.inventory.items.map((item) => ({
            name: finish(translateLoose(item.name)),
            quantity: item.quantity,
            condition: finish(translateLoose(item.condition)),
            ...(item.location ? { location: finish(translateLoose(item.location)) } : {}),
            notes: item.notes.trim() ? finish(translateLoose(item.notes)) : "",
            source: { name: item.name, condition: item.condition, ...(item.location ? { location: item.location } : {}), notes: item.notes },
            ...(() => {
              const values = [...new Set([item.name, item.location ?? "", item.notes].flatMap((text) => lineValues(scrubPersonalValues(text, book, true), book)))];
              return values.length ? { values } : {};
            })(),
          })),
        }
      : null,
    labels: Object.fromEntries(Object.keys(CONTRACT_DOCUMENT_TEXTS).map((key) => [key, fixedByKey.get(key)!])),
  };
}
