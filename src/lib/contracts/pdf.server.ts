/**
 * Generare PDF pentru contracte, cu fonturi Unicode încorporate (diacritice
 * românești) și antetul agenției. Rulează exclusiv pe server, cu pdf-lib —
 * bibliotecă pură JS, compatibilă cu runtime-ul nostru.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { CONTRACT_FONT_BOLD_B64, CONTRACT_FONT_REGULAR_B64 } from "./fonts";
import type { ContractPdfTranslation } from "./bilingual";
import { contractLanguage, type ContractLanguageCode } from "./languages";
import type { InventoryItem } from "./templates";
import { inventoryHasLocations, inventoryPdfColumns, inventoryPdfRow } from "./inventory";
import { commaDiacritics, commaDiacriticsDeep, roDateTime } from "./printed";
import { contractBodyBlocks } from "./viewing-table";

export type ContractPdfParty = {
  role: string;
  roleLabel: string;
  fullName: string;
  details: string[];
  signature?: {
    pngBase64: string;
    signedAt: string;
    ip: string | null;
    userAgent: string | null;
  } | null;
  citizenship?: string | null;
};

export type ContractPdfInput = {
  title: string;
  subtitle?: string | null;
  body: string;
  agency: {
    name: string;
    legalName?: string | null;
    cui?: string | null;
    registry?: string | null;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
    website?: string | null;
    legalRepresentative?: string | null;
    legalRepresentativeTitle?: string | null;
  };
  logo?: { bytes: Uint8Array; mime: string } | null;
  parties: ContractPdfParty[];
  rentalAgreement?: boolean;
  exclusiveRepresentation?: boolean;
  /** C7: GDPR notice annex, signed for receipt by every non-agent party. */
  gdprNotice?: { body: string; signers: ContractPdfParty[] } | null;
  inventory?: {
    propertyAddress: string;
    handoverDate: string;
    items: InventoryItem[];
  } | null;
  /**
   * BI1: a doua limbă a contractului. Numai când este dată se încarcă fontul extins
   * (latin extins, grec, chirilic); fără ea PDF-ul folosește fontul de până acum.
   */
  secondLanguage?: ContractLanguageCode | null;
  /**
   * BI3: traducerea contractului. Când există, documentul se așază pe două coloane
   * (româna în stânga, a doua limbă în dreapta); fără ea, așezarea este cea obișnuită.
   */
  translation?: ContractPdfTranslation | null;
};

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 56;
const NAVY = rgb(0.09, 0.14, 0.27);
const GOLD = rgb(0.72, 0.56, 0.24);
const INK = rgb(0.12, 0.14, 0.18);
const MUTED = rgb(0.42, 0.45, 0.52);

/**
 * CR3: așezarea se calculează de mai multe ori; rândurile unui text se împart o singură dată.
 * Fontul aparține unui singur document, deci memoria se eliberează odată cu el.
 */
const WRAPPED = new WeakMap<PDFFont, Map<string, string[]>>();
function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const key = `${size}|${maxWidth}|${text}`;
  let perFont = WRAPPED.get(font);
  if (!perFont) { perFont = new Map(); WRAPPED.set(font, perFont); }
  const known = perFont.get(key);
  if (known) return known;
  const out: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    if (paragraph.trim() === "") {
      out.push("");
      continue;
    }
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > maxWidth && line) {
        out.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    out.push(line);
  }
  perFont.set(key, out);
  return out;
}

/** BI3: ca `wrap`, dar un cuvânt mai lat decât coloana se rupe, ca să nu intre în coloana vecină. */
function wrapColumn(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const out: string[] = [];
  for (const line of wrap(text, font, size, maxWidth)) {
    if (font.widthOfTextAtSize(line, size) <= maxWidth) { out.push(line); continue; }
    let part = "";
    for (const char of line) {
      if (part && font.widthOfTextAtSize(part + char, size) > maxWidth) { out.push(part); part = char; } else part += char;
    }
    out.push(part);
  }
  return out;
}

/** BI3: titlu de capitol sau de articol — nu rămâne singur la finalul paginii. */
function isHeading(text: string): boolean {
  const value = text.trim();
  if (!/\p{L}/u.test(value) || value.length > 90 || value.startsWith("•") || value.startsWith("|")) return false;
  return value === value.toUpperCase() || /^(art\.|articolul|cap\.|capitolul)\s/i.test(value) || /^[IVXLC]+\.\s/.test(value);
}

/** Pune valorile într-un text fix tradus (`[[V1]]`, `[[V2]]`). */
const fill = (text: string, ...values: string[]) =>
  text.replace(/\[\[V(\d+)\]\]/g, (marker, index: string) => values[Number(index) - 1] ?? marker);

type DrawnLine = { page: number; x: number; y: number; text: string; width: number };
/** BI3: un rând de două coloane: paragraful românesc și perechea lui, cu liniile desenate. */
export type ContractPdfRow = {
  ro: string; translated: string;
  page: number; top: number; endPage: number; bottom: number;
  left: DrawnLine[]; right: DrawnLine[];
};
export type ContractPdfTableRow = { page: number; top: number; bottom: number; cells: { main: string[]; sub: string[] }[] };

/** Locul unei semnături; nu depinde de faptul că partea a semnat sau nu. */
export type ContractPdfSlot = { page: number; x: number; top: number; bottom: number; width: number };
/** CR3: unde stau părțile unei semnături: numele, imaginea, linia și rândurile dovezii (linia de bază). */
export type ContractPdfSlotParts = ContractPdfSlot & {
  parts: { name: number; image: { top: number; bottom: number } | null; rule: number; proof: number[] };
};
/** CR3: ce text de contract (sau de notă) stă pe pagina semnăturilor. */
export type ContractPdfClosing = {
  page: number;
  /** Rânduri de text pe pagina semnăturilor, deasupra lor. */
  lines: number;
  /** Rânduri de inventar pe pagina semnăturilor (fără capul de tabel). */
  rows: number;
  /** Ultimul articol, cu titlul lui, începe pe pagina semnăturilor. */
  wholeArticle: boolean;
  /** Tot textul secțiunii stă pe pagina semnăturilor. */
  wholeText: boolean;
  /** Spațiile au fost strânse ca semnăturile să încapă. */
  squeezed: boolean;
  /** Ultimele articole sau paragrafe au trecut cu semnăturile pe pagina lor. */
  moved: boolean;
};
export type ContractPdfText = { page: number; x: number; y: number; size: number; width: number; text: string };

/** SM1: unde au ajuns pe pagini ultimul conținut și secțiunea „SEMNĂTURI” (pagini numărate de la 0). */
export type ContractPdfLayout = {
  pageCount: number;
  /** Ultimul conținut dinaintea semnăturilor, cât se află pe pagina lor. */
  tail: { page: number; top: number; bottom: number } | null;
  signatures: { page: number; top: number; bottom: number };
  slots: ContractPdfSlot[];
  /** Sub această linie începe zona subsolului. */
  floor: number;
  /** BI3, numai la contractele bilingve: rândurile pe două coloane și rândurile de tabel. */
  rows?: ContractPdfRow[];
  tables?: ContractPdfTableRow[];
  /** Lățimea unei coloane și începutul coloanei din dreapta. */
  columns?: { width: number; left: number; right: number };
};
/** CR3: amănuntele așezării, pentru verificări: ce este desenat și unde. */
export type ContractPdfDetail = {
  /** Textul de pe pagina semnăturilor contractului. */
  closing: ContractPdfClosing | null;
  /** Nota GDPR, cu semnăturile de primire. */
  notice: { firstPage: number; closing: ContractPdfClosing; receipt: { page: number; top: number; bottom: number }; slots: ContractPdfSlotParts[] } | null;
  /** Semnăturile contractului, cu părțile fiecăreia. */
  slots: ContractPdfSlotParts[];
  /** Fiecare text desenat, cu linia lui de bază. */
  texts: ContractPdfText[];
  /** Unde este linia aurie din capul paginilor (marginea ei de jos). */
  rule: number;
};

const BI_GAP = 20;
const BI_SIZE = 9.5;
const BI_ROW_GAP = 3;
/** Înălțimea rândului cu numele limbilor, în capul fiecărei pagini bilingve. */
const BI_HEAD = 18;

const SIGNATURES_TITLE_SIZE = 13;
/**
 * CR3: blocul de semnături, la așezarea obișnuită și strâns la maximum. Înălțimea depinde numai de numărul
 * părților și de limbă, niciodată de semnături, deci documentul nu se repaginează când cineva semnează.
 * Strâns, rămâne loc pentru nume, imaginea întreagă, linie și toate rândurile dovezii.
 */
const SIGNATURE = {
  /** Spațiul dintre ultimul conținut și titlul „SEMNĂTURI”. */
  gap: [20, 8], titleGap: [18, 14],
  /** Înălțimea unui rând de două semnături. */
  row: [150, 126], rowBilingual: [150, 138],
  image: [32, 26], rule: [98, 89], proof: [112, 100],
  /** Nota GDPR: spațiul de deasupra confirmării de primire și cel de sub ea. */
  receiptAbove: [12, 6], receiptBelow: [16, 14],
} as const;
const between = (pair: readonly [number, number], tight: number) => pair[0] + (pair[1] - pair[0]) * tight;
/** Cât se pot strânge spațiile dintre paragrafe (rândurile de text rămân la distanța lor). */
const MIN_GAP_SCALE = 0.5;
/** Câte rânduri de text trebuie să însoțească semnăturile când ultimul articol nu încape întreg. */
const CLOSING_LINES = 8;
const RECEIPT = "Am primit un exemplar al acestei note.";

type Cut = { unit: number; line: number };
/** Cum se așază finalul unei secțiuni: unde se trece pe pagină nouă și cât se strâng spațiile. */
type SectionPlan = { cut: Cut | null; squeezePage: number; gapScale: number; tight: number };
const PLAIN: SectionPlan = { cut: null, squeezePage: -1, gapScale: 1, tight: 0 };
type Unit = { kind: "text" | "blank" | "row" | "fixed"; heading: boolean; lines: number; page: number; top: number; hard: number; soft: number };
type Outcome = { units: Unit[]; endPage: number; room: number; soft: number; lines: number; rows: number; cutPage: number; bottom: number };
type Plans = { main: SectionPlan; notice: SectionPlan };

/** Un punct numerotat al notei („1. Operatorul.”) este articolul ei. */
const isPoint = (text: string) => /^\d+\.\s+\p{Lu}/u.test(text.trim());
const never = () => false;

/**
 * CR3: alege așezarea finalului unei secțiuni (contract, inventar sau nota GDPR), în ordinea cerută:
 * a) semnăturile încap sub text; b) se strâng spațiile de pe pagina pe care se termină textul și blocul de
 * semnături; c) ultimele articole întregi (sau, dacă nu încap, ultimele paragrafe, cel puțin 8 rânduri) trec
 * cu semnăturile pe pagina următoare. Tot aici se evită pagina pe care textul ar lăsa doar câteva rânduri.
 */
function solveSection(
  mode: "text" | "inventory",
  height: (tight: number) => number,
  pageHeight: number,
  exec: (plan: SectionPlan) => Outcome,
): SectionPlan {
  const attempt = (cut: Cut | null): { plan: SectionPlan; out: Outcome } | null => {
    const base: SectionPlan = { ...PLAIN, cut };
    const first = exec(base);
    if (cut && first.cutPage !== first.endPage) return null;
    if (first.room >= height(0)) return { plan: base, out: first };
    const capacity = height(0) - height(1) + first.soft * (1 - MIN_GAP_SCALE);
    const need = height(0) - first.room + 0.01;
    if (need > capacity) return null;
    const tight = need / capacity;
    const plan: SectionPlan = { cut, squeezePage: first.endPage, gapScale: 1 - tight * (1 - MIN_GAP_SCALE), tight };
    const second = exec(plan);
    return second.room >= height(tight) ? { plan, out: second } : null;
  };
  const natural = attempt(null);
  const base = natural?.out ?? exec(PLAIN);
  const { units, endPage } = base;
  const solid = units.map((_, index) => index).filter((index) => units[index]!.kind !== "blank");
  if (!solid.length) return natural?.plan ?? PLAIN;
  const firstPage = units[solid[0]!]!.page;
  /** Trecut pe pagină nouă, textul de aici până la sfârșit trebuie să încapă, strâns, cu semnăturile. */
  const mayFit = (cut: Cut) => {
    let total = height(1);
    for (let index = cut.unit; index < units.length; index += 1) {
      const unit = units[index]!;
      const share = index === cut.unit && unit.lines ? (unit.lines - cut.line) / unit.lines : 1;
      total += unit.hard * share + unit.soft * MIN_GAP_SCALE;
    }
    return total <= pageHeight + 0.01;
  };
  /** Ce este deja pe pagina semnăturilor nu are de ce să fie mutat. */
  const already = (index: number) => natural !== null && units[index]!.page === endPage;
  const linesFrom = (cut: Cut) => units.slice(cut.unit).reduce((sum, unit) => sum + unit.lines, 0) - cut.line;

  if (mode === "inventory") {
    const rows = solid.filter((index) => units[index]!.kind === "row");
    if (natural && (natural.out.rows >= Math.min(3, rows.length) || firstPage === endPage)) return natural.plan;
    for (const back of [3, 2, 1]) {
      const index = rows[rows.length - back];
      if (index === undefined || already(index)) continue;
      const found = mayFit({ unit: index, line: 0 }) ? attempt({ unit: index, line: 0 }) : null;
      if (found) return found.plan;
    }
    if (natural) return natural.plan;
    const last = solid[solid.length - 1]!;
    return attempt({ unit: last, line: 0 })?.plan ?? PLAIN;
  }

  // Începuturile de articol: titlul (sau șirul de titluri) cu care începe.
  const articles = solid.filter((index, position) => units[index]!.heading && !(position > 0 && units[solid[position - 1]!]!.heading));
  const lastArticle = articles[articles.length - 1] ?? -1;
  if (natural && (natural.out.lines >= CLOSING_LINES || firstPage === endPage || (lastArticle >= 0 && units[lastArticle]!.page === endPage))) {
    return natural.plan;
  }
  // c) ultimele articole întregi, până când pagina semnăturilor are destul text.
  let best: SectionPlan | null = null;
  for (const index of articles.slice(-6).reverse()) {
    if (already(index)) continue;
    const cut = { unit: index, line: 0 };
    const found = mayFit(cut) ? attempt(cut) : null;
    if (!found) break;
    best = found.plan;
    if (linesFrom(cut) >= CLOSING_LINES) break;
  }
  if (best) return best;
  // Ultimul articol nu încape întreg: ultimele lui paragrafe, atâtea cât să fie cel puțin 8 rânduri lângă semnături.
  const inside = solid.filter((index) => index > lastArticle && units[index]!.kind === "text" && !units[index]!.heading);
  const afterHeading = (index: number) => { const position = solid.indexOf(index); return position > 0 && units[solid[position - 1]!]!.heading; };
  const usable = (cut: Cut) => !already(cut.unit) && mayFit(cut);
  const enough = [...inside].reverse().find((index) => linesFrom({ unit: index, line: 0 }) >= CLOSING_LINES && !afterHeading(index));
  if (enough !== undefined && usable({ unit: enough, line: 0 })) {
    const found = attempt({ unit: enough, line: 0 });
    if (found) return found.plan;
  }
  // Paragrafele întregi sunt prea lungi: se desparte un paragraf, ca semnăturile să aibă exact 8 rânduri lângă ele.
  for (const index of [...inside].reverse()) {
    const line = linesFrom({ unit: index, line: 0 }) - CLOSING_LINES;
    if (line <= 0) continue;
    const cut = { unit: index, line };
    if (line < units[index]!.lines && usable(cut)) {
      const found = attempt(cut);
      if (found) return found.plan;
    }
    break;
  }
  if (natural) return natural.plan;
  // Nici 8 rânduri nu încap cu semnăturile: cât mai multe dintre ultimele paragrafe.
  for (const index of inside) {
    const cut = { unit: index, line: 0 };
    if (linesFrom(cut) >= CLOSING_LINES || !mayFit(cut)) continue;
    const found = attempt(cut);
    if (found) return found.plan;
  }
  // Măcar ultimul paragraf rămâne lângă semnături.
  return attempt({ unit: solid[solid.length - 1]!, line: 0 })?.plan ?? PLAIN;
}

export async function buildContractPdf(input: ContractPdfInput): Promise<Uint8Array> {
  return (await buildContractPdfWithLayout(input)).bytes;
}

/**
 * CR2: la afișare, ş/ţ cu sedilă din textul românesc devin ș/ț. Datele salvate rămân cum sunt, iar coloana celei
 * de-a doua limbi nu se atinge (în turcă „ş” este litera corectă).
 */
function romanianLetters(input: ContractPdfInput): ContractPdfInput {
  // Un text dat direct în a doua limbă (fără traducere pe rânduri) nu este românesc: rămâne neatins.
  if (input.secondLanguage && !input.translation) return input;
  const ro = <T,>(value: T): T => commaDiacriticsDeep(value);
  const rows = <R extends { ro: string }>(list: R[]): R[] => list.map((row) => ({ ...row, ro: commaDiacritics(row.ro) }));
  const person = (party: ContractPdfParty): ContractPdfParty => ({ ...party, fullName: commaDiacritics(party.fullName), details: ro(party.details), roleLabel: commaDiacritics(party.roleLabel) });
  return {
    ...input,
    title: commaDiacritics(input.title),
    subtitle: input.subtitle ? commaDiacritics(input.subtitle) : input.subtitle,
    body: commaDiacritics(input.body),
    agency: ro(input.agency),
    parties: input.parties.map(person),
    gdprNotice: input.gdprNotice ? { body: commaDiacritics(input.gdprNotice.body), signers: input.gdprNotice.signers.map(person) } : input.gdprNotice,
    inventory: input.inventory ? { ...input.inventory, propertyAddress: commaDiacritics(input.inventory.propertyAddress), items: ro(input.inventory.items) } : input.inventory,
    translation: input.translation
      ? { ...input.translation, body: rows(input.translation.body), gdprNotice: input.translation.gdprNotice ? rows(input.translation.gdprNotice) : input.translation.gdprNotice }
      : input.translation,
  };
}

/** La calculul așezării nu se desenează nimic. */
const DRY_PAGE = { drawText() {}, drawRectangle() {}, drawImage() {}, drawLine() {} } as unknown as PDFPage;

export async function buildContractPdfWithLayout(
  raw: ContractPdfInput,
): Promise<{ bytes: Uint8Array; layout: ContractPdfLayout; detail: ContractPdfDetail }> {
  const input = romanianLetters(raw);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);

  let regular: PDFFont;
  let bold: PDFFont;
  try {
    let regularB64 = CONTRACT_FONT_REGULAR_B64;
    let boldB64 = CONTRACT_FONT_BOLD_B64;
    if (input.secondLanguage || input.translation) {
      // Aceleași lățimi de literă ca fontul obișnuit, deci textul românesc se așază la fel.
      const extended = await import("./fonts-extended.server");
      regularB64 = extended.CONTRACT_FONT_EXTENDED_REGULAR_B64;
      boldB64 = extended.CONTRACT_FONT_EXTENDED_BOLD_B64;
    }
    regular = await doc.embedFont(Buffer.from(regularB64, "base64"), {
      subset: true,
    });
    bold = await doc.embedFont(Buffer.from(boldB64, "base64"), { subset: true });
  } catch {
    regular = await doc.embedFont(StandardFonts.Helvetica);
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  }

  /* Imaginile se pregătesc o singură dată; așezarea nu depinde de ele. */
  let logo: { image: PDFImage; width: number; height: number } | null = null;
  if (input.logo) {
    try {
      const image = input.logo.mime.includes("png") ? await doc.embedPng(input.logo.bytes) : await doc.embedJpg(input.logo.bytes);
      const scaled = image.scaleToFit(120, 48);
      logo = { image, width: scaled.width, height: scaled.height };
    } catch {
      /* logo invalid — antetul rămâne text */
    }
  }
  const signatureImages = new Map<string, PDFImage | null>();
  for (const party of [...input.parties, ...(input.gdprNotice?.signers ?? [])]) {
    const png = party.signature?.pngBase64;
    if (!png || signatureImages.has(png)) continue;
    try {
      signatureImages.set(png, await doc.embedPng(Buffer.from(png.replace(/^data:image\/\w+;base64,/, ""), "base64")));
    } catch {
      signatureImages.set(png, null); // semnătură ilizibilă — rămâne dovada text
    }
  }

  const width = A4[0];
  const contentWidth = width - MARGIN * 2;
  const bi = input.translation ?? null;
  const FLOOR = MARGIN + 24;
  const PAGE_TOP = A4[1] - MARGIN;
  const RULE = A4[1] - 51;
  // La contractele bilingve fiecare pagină nouă începe sub numele limbilor.
  const FRESH_TOP = PAGE_TOP - (bi ? BI_HEAD : 0);
  const columnWidth = (contentWidth - 32) / 2;
  const signatureParties = input.rentalAgreement
    ? input.parties.filter((party) => party.role === "landlord" || party.role === "tenant")
    : input.exclusiveRepresentation
      ? input.parties.filter((party) => party.role === "agent" || party.role === "seller")
    : input.parties;
  const slots = signatureParties.length === 2 ? signatureParties : input.parties;
  const signatureRows = Math.max(1, Math.ceil(slots.length / 2));
  const rowHeight = (tight: number) => between(bi ? SIGNATURE.rowBilingual : SIGNATURE.row, tight);
  const signaturesHeight = (tight: number) =>
    between(SIGNATURE.gap, tight) + SIGNATURES_TITLE_SIZE * 1.5 + between(SIGNATURE.titleGap, tight) + signatureRows * rowHeight(tight);
  const signaturesTogether = FRESH_TOP - signaturesHeight(1) >= FLOOR;
  const label = (key: string) => bi?.labels[key] ?? "";
  const biWidth = (contentWidth - BI_GAP) / 2;
  const biRight = MARGIN + biWidth + BI_GAP;
  const noticeRows = input.gdprNotice ? Math.max(1, Math.ceil(input.gdprNotice.signers.length / 2)) : 0;
  const receiptLines = bi
    ? Math.max(wrapColumn(RECEIPT, bold, 10, biWidth).length, label("gdprReceipt").trim() ? wrapColumn(label("gdprReceipt").trim(), bold, 10, biWidth).length : 0, 1)
    : wrap(RECEIPT, bold, 10, contentWidth).length;
  const noticeHeight = (tight: number) =>
    between(SIGNATURE.receiptAbove, tight) + receiptLines * 15 + between(SIGNATURE.receiptBelow, tight) + noticeRows * rowHeight(tight);

  type Marks = {
    tail: ContractPdfLayout["tail"]; signatures: ContractPdfLayout["signatures"]; slots: ContractPdfSlotParts[];
    closing: ContractPdfClosing | null; notice: ContractPdfDetail["notice"]; texts: ContractPdfText[];
    rows: ContractPdfRow[]; tables: ContractPdfTableRow[]; pages: number;
  };

  /** Desenează tot documentul după planul dat; la `dryRun` doar calculează unde ajunge fiecare parte. */
  const flow = (plans: Plans, dryRun: boolean): { main: Outcome | null; notice: Outcome | null; marks: Marks } => {
    let pageNo = 0;
    let page: PDFPage = dryRun ? DRY_PAGE : doc.addPage(A4);
    let y = PAGE_TOP;
    let biPageHead: (() => void) | null = null;
    const texts: ContractPdfText[] = [];
    const rowMarks: ContractPdfRow[] = [];
    const tableMarks: ContractPdfTableRow[] = [];

    const put = (value: string, at: { x: number; y: number; size: number; font: PDFFont; color: typeof INK }) => {
      if (dryRun) return;
      page.drawText(value, at);
      texts.push({ page: pageNo, x: at.x, y: at.y, size: at.size, width: at.font.widthOfTextAtSize(value, at.size), text: value });
    };
    const newPage = () => {
      pageNo += 1;
      page = dryRun ? DRY_PAGE : doc.addPage(A4);
      y = PAGE_TOP;
      page.drawRectangle({ x: MARGIN, y: RULE, width: contentWidth, height: 1.5, color: GOLD });
      biPageHead?.();
    };
    const fitsHere = (height: number) => y - height >= FLOOR;
    const ensure = (needed: number) => {
      if (y - needed < FLOOR) newPage();
    };

    /* CR3: secțiunea al cărei final se așază cu semnăturile. */
    let plan = PLAIN;
    let zone = false;
    let article: (text: string) => boolean = never;
    let units: Unit[] = [];
    let softLog: number[] = [];
    let lineLog: number[] = [];
    let rowLog: number[] = [];
    let cutPage = -1;
    const beginSection = (sectionPlan: SectionPlan, isArticle: (text: string) => boolean) => {
      plan = sectionPlan; zone = true; article = isArticle; units = []; softLog = []; lineLog = []; rowLog = []; cutPage = -1;
    };
    const endSection = (): Outcome => {
      zone = false;
      return { units, endPage: pageNo, room: y - FLOOR, soft: softLog[pageNo] ?? 0, lines: lineLog[pageNo] ?? 0, rows: rowLog[pageNo] ?? 0, cutPage, bottom: y };
    };
    /** Spațiu dintre paragrafe: se poate strânge pe pagina pe care se termină textul. */
    const soft = (amount: number) => {
      if (!zone) { y -= amount; return; }
      softLog[pageNo] = (softLog[pageNo] ?? 0) + amount;
      const unit = units[units.length - 1];
      if (unit) unit.soft += amount;
      y -= pageNo === plan.squeezePage ? amount * plan.gapScale : amount;
    };
    const cutHere = (unit: number, line: number) => {
      if (!plan.cut || plan.cut.unit !== unit || plan.cut.line !== line) return;
      newPage();
      cutPage = pageNo;
    };
    const open = (kind: Unit["kind"], heading: boolean, lines: number, hard: number): number => {
      if (!zone) return -1;
      cutHere(units.length, 0);
      units.push({ kind, heading, lines, page: pageNo, top: y, hard, soft: 0 });
      return units.length - 1;
    };
    const placed = (id: number) => { const unit = units[id]; if (unit) { unit.page = pageNo; unit.top = y; } };
    const counted = (lines: number) => { if (zone) lineLog[pageNo] = (lineLog[pageNo] ?? 0) + lines; };
    const closingOf = (out: Outcome, sectionPlan: SectionPlan): ContractPdfClosing => {
      const solid = out.units.filter((unit) => unit.kind !== "blank");
      let start: Unit | null = null;
      for (let index = solid.length - 1; index >= 0; index -= 1) {
        if (!solid[index]!.heading) continue;
        let first = index;
        while (first > 0 && solid[first - 1]!.heading) first -= 1;
        start = solid[first]!;
        break;
      }
      return {
        page: out.endPage, lines: out.lines, rows: out.rows, wholeArticle: start !== null && start.page === out.endPage,
        wholeText: solid.length > 0 && solid[0]!.page === out.endPage, squeezed: sectionPlan.squeezePage >= 0, moved: sectionPlan.cut !== null,
      };
    };

    const text = (
      value: string,
      opts: { size?: number; font?: PDFFont; color?: typeof INK; gap?: number } = {},
    ) => {
      const size = opts.size ?? 10.5;
      const font = opts.font ?? regular;
      const paragraphs = value.split(/\r?\n/);
      for (const paragraph of paragraphs) {
        const lines = paragraph.trim() ? wrap(paragraph, font, size, contentWidth) : [""];
        const paragraphHeight = lines.length * size * 1.5;
        if (paragraphHeight <= A4[1] - MARGIN * 2 - 48) ensure(paragraphHeight + 4);
        for (const line of lines) {
          ensure(size + 4);
          if (line) put(line, { x: MARGIN, y: y - size, size, font, color: opts.color ?? INK });
          y -= size * 1.5;
        }
      }
      y -= opts.gap ?? 0;
    };
    /** Un paragraf al textului: o unitate care poate trece, întreagă sau de la un rând, pe pagina semnăturilor. */
    const paragraph = (value: string, size: number) => {
      const lineHeight = size * 1.5;
      if (!value.trim()) {
        const id = open("blank", false, 0, 0);
        ensure(lineHeight + 4);
        placed(id);
        soft(lineHeight);
        return;
      }
      const lines = wrap(value, regular, size, contentWidth);
      const id = open("text", article(value), lines.length, lines.length * lineHeight);
      if (lines.length * lineHeight <= A4[1] - MARGIN * 2 - 48) ensure(lines.length * lineHeight + 4);
      lines.forEach((line, index) => {
        if (index && id >= 0) cutHere(id, index);
        ensure(size + 4);
        if (!index) placed(id);
        if (line) put(line, { x: MARGIN, y: y - size, size, font: regular, color: INK });
        y -= lineHeight;
        counted(1);
      });
    };

    /* Antet agenție */
    let headerBottom = y;
    if (logo) {
      page.drawImage(logo.image, { x: MARGIN, y: y - logo.height, width: logo.width, height: logo.height });
      headerBottom = y - logo.height;
    }

    const agencyLines = [
      input.agency.legalName || input.agency.name,
      [input.agency.cui ? `CUI ${input.agency.cui}` : null, input.agency.registry]
        .filter(Boolean)
        .join(" · "),
      input.agency.address ?? "",
      [input.agency.phone, input.agency.email].filter(Boolean).join(" · "),
    ].filter((l) => l && l.trim() !== "");

    let ay = y - 4;
    for (const line of agencyLines) {
      const size = 8.5;
      const w = regular.widthOfTextAtSize(line, size);
      put(line, { x: width - MARGIN - w, y: ay - size, size, font: regular, color: MUTED });
      ay -= size * 1.45;
    }

    y = Math.min(headerBottom, ay) - 14;
    page.drawRectangle({ x: MARGIN, y, width: contentWidth, height: 2, color: GOLD });
    y -= 26;

    /* Titlu */
    if (!bi) {
      if (input.title || input.rentalAgreement || input.exclusiveRepresentation) text((input.rentalAgreement ? "CONTRACT DE INCHIRIERE" : input.exclusiveRepresentation ? "CONTRACT DE REPREZENTARE EXCLUSIVA" : input.title).toUpperCase(), {
        size: 15,
        font: bold,
        color: NAVY,
        gap: 2,
      });
      if (input.rentalAgreement) text("(Semnat electronic)", { size: 9.5, color: MUTED, gap: 8 });
      else if (input.subtitle) text(input.subtitle, { size: 9.5, color: MUTED, gap: 8 });
      else y -= 8;
    }

    /* Corpul contractului */
    const widths = [90, contentWidth - 190, 100];
    const tableRow = (values: string[], header: boolean) => {
      const rowFont = header ? bold : regular;
      const cells = values.map((value, i) => wrap(value, rowFont, 9, (widths[i] ?? 100) - 12));
      return { rowFont, cells, height: Math.max(26, ...cells.map((lines) => lines.length * 13 + 12)) };
    };

    /* BI3: contract bilingv, pe două coloane */
    type PairStyle = { size?: number; font?: PDFFont; color?: typeof INK; gap?: number; keep?: number };
    const pairLines = (ro: string, translated: string, style: PairStyle) => {
      const size = style.size ?? BI_SIZE;
      const font = style.font ?? regular;
      return {
        size, font,
        left: ro.trim() ? wrapColumn(ro.trim(), font, size, biWidth) : [],
        right: translated.trim() ? wrapColumn(translated.trim(), font, size, biWidth) : [],
      };
    };
    /**
     * Un paragraf și perechea lui încep la aceeași înălțime; următorul rând începe sub cel mai
     * lung dintre ele. Un paragraf lung continuă pe pagina următoare, în ambele coloane.
     */
    const pair = (ro: string, translated: string, style: PairStyle = {}) => {
      const { size, font, left, right } = pairLines(ro, translated, style);
      const lineHeight = size * 1.5;
      const count = Math.max(left.length, right.length);
      if (!count) {
        const id = open("blank", false, 0, 0);
        placed(id);
        if (y < FRESH_TOP && fitsHere(lineHeight)) soft(lineHeight);
        return;
      }
      const id = open("text", article(ro), count, count * lineHeight);
      // Un titlu rămâne cu începutul textului de sub el; un paragraf nu lasă o singură linie la finalul paginii.
      if (!fitsHere((style.keep ? count : Math.min(count, 2)) * lineHeight + (style.keep ?? 0))) newPage();
      placed(id);
      const mark: ContractPdfRow = { ro, translated, page: pageNo, top: y, endPage: 0, bottom: 0, left: [], right: [] };
      for (let index = 0; index < count; index += 1) {
        if (index && id >= 0) cutHere(id, index);
        if (!fitsHere(lineHeight)) newPage();
        const baseline = y - size;
        for (const [line, x, list] of [[left[index], MARGIN, mark.left], [right[index], biRight, mark.right]] as const) {
          if (!line) continue;
          put(line, { x, y: baseline, size, font, color: style.color ?? INK });
          list.push({ page: pageNo, x, y: baseline, text: line, width: font.widthOfTextAtSize(line, size) });
        }
        y -= lineHeight;
        counted(1);
      }
      soft(style.gap ?? 0);
      mark.endPage = pageNo;
      mark.bottom = y;
      if (!dryRun) rowMarks.push(mark);
    };
    type BiCell = { main: string; sub?: string | undefined };
    type BiTableStyle = { size: number; line: number; pad: number; min: number };
    /** Un singur tabel: valoarea românească, iar sub ea traducerea (când există și diferă). */
    const biTableRow = (cells: BiCell[], columnWidths: number[], style: BiTableStyle, header: boolean, onNewPage?: () => void) => {
      const font = header ? bold : regular;
      const sets = cells.map((cell, index) => {
        const inner = (columnWidths[index] ?? 100) - style.pad * 2;
        const sub = cell.sub?.trim() ?? "";
        return {
          main: wrapColumn(cell.main || "—", font, style.size, inner),
          sub: sub && sub !== cell.main.trim() ? wrapColumn(sub, font, style.size - 0.6, inner) : [],
        };
      });
      const height = Math.max(style.min, ...sets.map((set) => (set.main.length + set.sub.length) * style.line + style.pad * 2));
      if (!fitsHere(height + 2)) { newPage(); onNewPage?.(); }
      let x = MARGIN;
      sets.forEach((set, index) => {
        const cellWidth = columnWidths[index] ?? 100;
        page.drawRectangle({ x, y: y - height, width: cellWidth, height, borderColor: MUTED, borderWidth: 0.5 });
        set.main.forEach((line, row) => put(line, {
          x: x + style.pad, y: y - style.pad - style.size - row * style.line, size: style.size, font, color: header ? NAVY : INK,
        }));
        set.sub.forEach((line, row) => put(line, {
          x: x + style.pad, y: y - style.pad - style.size - (set.main.length + row) * style.line, size: style.size - 0.6, font, color: MUTED,
        }));
        x += cellWidth;
      });
      if (!dryRun) tableMarks.push({ page: pageNo, top: y, bottom: y - height, cells: sets });
      y -= height;
      return height;
    };
    /** Un rând de tabel ca unitate a secțiunii; `repeat` redesenează capul de tabel pe pagina nouă. */
    const rowUnit = (lines: number, inventoryRow: boolean, repeat: (() => void) | null, draw: () => void) => {
      const before = pageNo;
      const id = open("row", false, lines, 0);
      if (pageNo !== before) repeat?.();
      const top = y;
      const startPage = pageNo;
      draw();
      placed(id);
      const unit = units[id];
      if (unit) { unit.hard = pageNo === startPage ? top - y : PAGE_TOP - y; unit.top = pageNo === startPage ? top : PAGE_TOP; }
      if (zone && inventoryRow) rowLog[pageNo] = (rowLog[pageNo] ?? 0) + 1;
      else counted(lines);
    };

    if (bi) {
      const upper = (value: string) => value.toLocaleUpperCase(bi.language);
      const roTitle = (input.rentalAgreement ? "CONTRACT DE INCHIRIERE" : input.exclusiveRepresentation ? "CONTRACT DE REPREZENTARE EXCLUSIVA" : input.title).toUpperCase();
      const translatedTitle = input.rentalAgreement ? label("title.rent_agreement") : input.exclusiveRepresentation ? label("title.exclusive_representation") : (bi.title ?? "");
      if (roTitle) {
        text(roTitle, { size: 15, font: bold, color: NAVY, gap: translatedTitle ? 0 : 2 });
        if (translatedTitle) text(upper(translatedTitle), { size: 12, font: bold, color: MUTED, gap: 2 });
      }
      const roSubtitle = input.rentalAgreement ? "(Semnat electronic)" : input.subtitle;
      const translatedSubtitle = input.rentalAgreement ? label("signedElectronically") : bi.subtitle;
      if (roSubtitle) text([roSubtitle, translatedSubtitle].filter(Boolean).join(" / "), { size: 9.5, color: MUTED, gap: 8 });
      else y -= 8;

      const languageName = contractLanguage(bi.language)?.nativeName ?? bi.language;
      const columnHead = () => {
        put("Română", { x: MARGIN, y: y - 8, size: 8, font: bold, color: MUTED });
        put(languageName, { x: biRight, y: y - 8, size: 8, font: bold, color: MUTED });
        page.drawRectangle({ x: MARGIN, y: y - 12.5, width: contentWidth, height: 0.5, color: MUTED });
        y -= BI_HEAD;
      };
      columnHead();
      biPageHead = columnHead;

      const paragraphs = bi.body;
      const lineHeight = BI_SIZE * 1.5;
      let lastIndex = paragraphs.length - 1;
      while (lastIndex > 0 && !(paragraphs[lastIndex]?.ro ?? "").trim()) lastIndex -= 1;
      const cellsOf = (line: string) => line.trim().split("|").slice(1, -1).map((value) => value.trim());
      if (!input.inventory) beginSection(plans.main, isHeading);
      for (let index = 0; index < paragraphs.length; index += 1) {
        const row = paragraphs[index]!;
        if (row.ro.trim() === "| Referință | Adresă | Preț |" && paragraphs[index + 1]?.ro.trim() === "| --- | --- | --- |") {
          // Tabelul de vizionare: un singur tabel, cu antetul în ambele limbi.
          const translatedHead = cellsOf(row.translated);
          const viewStyle = { size: 9, line: 13, pad: 6, min: 26 };
          rowUnit(1, false, null, () => biTableRow(cellsOf(row.ro).map((main, cell) => ({ main, sub: translatedHead[cell] })), widths, viewStyle, true));
          index += 1;
          while (paragraphs[index + 1]?.ro.trim().startsWith("|")) {
            const cells = cellsOf(paragraphs[index + 1]!.ro);
            if (cells.length !== 3) break;
            rowUnit(1, false, null, () => biTableRow(cells.map((main) => ({ main })), widths, viewStyle, false));
            index += 1;
          }
          soft(12);
          continue;
        }
        if (!input.inventory && index === lastIndex) {
          pair(row.ro, row.translated, { gap: 12 });
          continue;
        }
        let keep = 0;
        if (isHeading(row.ro)) {
          let next = index + 1;
          while (next < paragraphs.length && !(paragraphs[next]?.ro ?? "").trim()) next += 1;
          const following = paragraphs[next];
          if (following) {
            const lines = pairLines(following.ro, following.translated, {});
            keep = BI_ROW_GAP + (next - index - 1) * lineHeight + Math.min(2, Math.max(lines.left.length, lines.right.length)) * lineHeight;
          }
        }
        pair(row.ro, row.translated, { gap: row.ro.trim() ? BI_ROW_GAP : 0, keep });
      }

      if (input.inventory) {
        newPage();
        y -= 6;
        beginSection(plans.main, never);
        pair("ANEXA 1 - INVENTAR IMOBIL", label("inventoryTitle"), { size: 12, font: bold, color: NAVY, gap: 8 });
        const address = input.inventory.propertyAddress || "__________";
        pair(
          `Inventar al bunurilor aflate in imobilul situat in ${address}, predate de proprietar chiriasului la data inceperii contractului de inchiriere.`,
          fill(label("inventoryIntro"), address),
          { gap: 12 },
        );
        const withLocation = inventoryHasLocations(input.inventory.items);
        const tableColumns = inventoryPdfColumns(contentWidth, withLocation);
        const columns = tableColumns.map((column) => column.width);
        const headStyle = { size: 8, line: 10, pad: 4, min: 22 };
        const rowStyle = { size: 7.7, line: 10, pad: 4, min: 22 };
        // CR3: pe fiecare pagină nouă a tabelului, capul de tabel se repetă.
        const tableHead = () => { biTableRow(tableColumns.map((column) => ({ main: column.label, sub: label(`inventoryColumn.${column.label}`) })), columns, headStyle, true); };
        const continued = () => { y -= 4; tableHead(); };
        tableHead();
        input.inventory.items.forEach((item, itemIndex) => {
          const translated = bi.inventory?.items[itemIndex];
          // Cantitatea este un număr: apare o singură dată.
          const subs = !translated ? [] : withLocation
            ? [translated.name, "", translated.condition, translated.location ?? "", translated.notes]
            : [translated.name, "", translated.condition, translated.notes];
          rowUnit(1, true, continued, () => biTableRow(inventoryPdfRow(item, withLocation).map((main, cell) => ({ main, sub: subs[cell] })), columns, rowStyle, false, continued));
        });
        const count = String(input.inventory.items.length);
        const total = `Total articole inventariate: ${count}`;
        const translatedTotal = fill(label("inventoryTotal"), count);
        const closingText =
          "Prezentul inventar a fost intocmit in 2 (doua) exemplare, cate unul pentru fiecare parte, si face parte integranta din contractul de inchiriere.";
        const translatedClosing = label("inventoryClosing");
        // Totalul și textul de încheiere însoțesc semnăturile.
        const before = pageNo;
        open("fixed", false, 0, 0);
        soft(pageNo === before ? 14 : 0);
        pair(total, translatedTotal, { font: bold, gap: 4 });
        pair(closingText, translatedClosing, { gap: 8 });
      }
    }

    const bodyBlocks = bi ? [] : contractBodyBlocks(input.body);
    if (!bi && !input.inventory) beginSection(plans.main, isHeading);
    for (const block of bodyBlocks) {
      if (block.type === "text") {
        for (const line of block.text.split(/\r?\n/)) paragraph(line, 10.5);
        soft(12);
        continue;
      }
      block.rows.forEach((row, i) => {
        const { rowFont, cells, height } = tableRow(row, i === 0);
        rowUnit(Math.max(...cells.map((lines) => lines.length)), false, null, () => {
          ensure(height + 4);
          let x = MARGIN;
          cells.forEach((lines, column) => {
            const w = widths[column] ?? 100;
            page.drawRectangle({ x, y: y - height, width: w, height, borderColor: MUTED, borderWidth: 0.5 });
            lines.forEach((line, j) => put(line, { x: x + 6, y: y - 15 - j * 13, size: 9, font: rowFont, color: INK }));
            x += w;
          });
          y -= height;
        });
      });
      soft(12);
    }

    if (input.inventory && !bi) {
      newPage();
      y -= 18;
      beginSection(plans.main, never);
      open("fixed", false, 0, 0);
      text("ANEXA 1 - INVENTAR IMOBIL", { size: 14, font: bold, color: NAVY, gap: 8 });
      text(
        `Inventar al bunurilor aflate in imobilul situat in ${input.inventory.propertyAddress || "__________"}, predate de proprietar chiriasului la data inceperii contractului de inchiriere.`,
        { size: 10, gap: 12 },
      );
      // INV1: „Locatie” apare doar la inventarele vechi care o au completată.
      const withLocation = inventoryHasLocations(input.inventory.items);
      const tableColumns = inventoryPdfColumns(contentWidth, withLocation);
      const columns = tableColumns.map((column) => column.width);
      const labels = tableColumns.map((column) => column.label);
      const drawRow = (values: string[], header = false, onNewPage?: () => void) => {
        const lineSets = values.map((value, index) =>
          wrap(value || "—", header ? bold : regular, header ? 8 : 7.7, columns[index]! - 8),
        );
        const height = Math.max(22, ...lineSets.map((lines) => lines.length * 10 + 8));
        if (y - (height + 2) < FLOOR) { newPage(); onNewPage?.(); }
        let x = MARGIN;
        page.drawRectangle({ x, y: y - height, width: contentWidth, height, borderColor: MUTED, borderWidth: 0.5 });
        lineSets.forEach((lines, index) => {
          lines.forEach((line, lineIndex) => {
            put(line, {
              x: x + 4,
              y: y - 12 - lineIndex * 10,
              size: header ? 8 : 7.7,
              font: header ? bold : regular,
              color: header ? NAVY : INK,
            });
          });
          x += columns[index]!;
          if (index < columns.length - 1) {
            page.drawLine({ start: { x, y }, end: { x, y: y - height }, thickness: 0.5, color: MUTED });
          }
        });
        y -= height;
      };
      // CR3: pe fiecare pagină nouă a tabelului, capul de tabel se repetă.
      const continued = () => { y -= 8; drawRow(labels, true); };
      drawRow(labels, true);
      input.inventory.items.forEach((item) =>
        rowUnit(1, true, continued, () => drawRow(inventoryPdfRow(item, withLocation), false, continued)),
      );
      const total = `Total articole inventariate: ${input.inventory.items.length}`;
      const closingText =
        "Prezentul inventar a fost intocmit in 2 (doua) exemplare, cate unul pentru fiecare parte, si face parte integranta din contractul de inchiriere.";
      // Totalul și textul de încheiere însoțesc semnăturile.
      const before = pageNo;
      open("fixed", false, 0, 0);
      soft(pageNo === before ? 14 : 18);
      text(total, { size: 9.5, font: bold, gap: 4 });
      text(closingText, { size: 9.5, gap: 8 });
    }
    const mainOut = zone ? endSection() : null;
    const mainTight = signaturesTogether ? plans.main.tight : 0;

    const drawSignatureSlots = (
      list: ContractPdfParty[],
      tight: number,
      titleFor: (party: ContractPdfParty) => string,
      nameFor: (party: ContractPdfParty) => string,
      onSlot: (slot: ContractPdfSlotParts) => void,
      translatedTitleFor?: (party: ContractPdfParty) => string,
    ) => {
      const row = rowHeight(tight);
      const imageAt = between(SIGNATURE.image, tight);
      const ruleAt = between(SIGNATURE.rule, tight);
      const proofAt = between(SIGNATURE.proof, tight);
      for (const [index, party] of list.entries()) {
        const x = MARGIN + (index % 2) * (columnWidth + 32);
        const top = y - Math.floor(index / 2) * row;
        const slot: ContractPdfSlotParts = { page: pageNo, x, top, bottom: top - row, width: columnWidth, parts: { name: 0, image: null, rule: top - ruleAt, proof: [] } };
        put(titleFor(party), { x, y: top, size: 10.5, font: bold, color: NAVY });
        // BI3: rolul în a doua limbă, sub cel românesc; fără el, așezarea este cea obișnuită.
        const translatedTitle = translatedTitleFor ? wrapColumn(translatedTitleFor(party), bold, 8, columnWidth)[0] ?? "" : "";
        if (translatedTitle) put(translatedTitle, { x, y: top - 10, size: 8, font: bold, color: MUTED });
        slot.parts.name = top - (translatedTitle ? 22 : 18);
        put(nameFor(party), { x, y: slot.parts.name, size: 9, font: regular, color: INK });
        page.drawRectangle({ x, y: top - ruleAt, width: columnWidth, height: 0.8, color: MUTED });

        if (party.signature) {
          const png = signatureImages.get(party.signature.pngBase64) ?? null;
          if (png) {
            const scaled = png.scaleToFit(180, 60);
            page.drawImage(png, { x, y: top - imageAt - scaled.height, width: scaled.width, height: scaled.height });
            slot.parts.image = { top: top - imageAt, bottom: top - imageAt - scaled.height };
          }
          const proof = [
            `Semnat electronic olograf la ${roDateTime(new Date(party.signature.signedAt))}`,
            party.signature.ip ? `IP ${party.signature.ip}` : null,
          ]
            .filter(Boolean)
            .join(" · ");
          const translatedProof = bi
            ? [
                fill(label("signedProof"), roDateTime(new Date(party.signature.signedAt))),
                party.signature.ip ? fill(label("signedIp"), party.signature.ip) : null,
              ].filter(Boolean).join(" · ")
            : null;
          const proofLines = [...wrap(proof, regular, 7, columnWidth), ...(translatedProof ? wrapColumn(translatedProof, regular, 7, columnWidth) : [])];
          for (const [lineIndex, line] of proofLines.entries()) {
            put(line, { x, y: top - proofAt - lineIndex * 9, size: 7, font: regular, color: MUTED });
            slot.parts.proof.push(top - proofAt - lineIndex * 9);
          }
        } else {
          put(bi ? `Semnătura / ${label("signature")}` : "Semnătura", { x, y: top - proofAt, size: 7.5, font: regular, color: MUTED });
        }
        onSlot(slot);
      }
      y -= Math.ceil(list.length / 2) * row;
    };

    /* Semnături: imediat după ultimul conținut, pe pagina pe care se termină textul */
    const slotMarks: ContractPdfSlotParts[] = [];
    const signatureTitle = (party: ContractPdfParty) => input.exclusiveRepresentation && party.role === "agent"
        ? "PRESTATOR"
        : input.exclusiveRepresentation && party.role === "seller"
          ? "BENEFICIAR"
          : party.role === "landlord" ? "PROPRIETAR" : party.role === "tenant" ? "CHIRIAS" : party.roleLabel.toUpperCase();
    const signatureName = (party: ContractPdfParty) =>
      input.exclusiveRepresentation && party.role === "agent" ? (input.agency.legalName || input.agency.name) : party.fullName;
    if (!fitsHere(signaturesTogether ? signaturesHeight(mainTight) : between(SIGNATURE.gap, 0) + SIGNATURES_TITLE_SIZE * 1.5 + between(SIGNATURE.titleGap, 0) + rowHeight(0))) newPage();
    const signaturesPage = pageNo;
    const signaturesTop = y;
    const lastUnit = mainOut ? [...mainOut.units].reverse().find((unit) => unit.kind !== "blank") : undefined;
    const tail: ContractPdfLayout["tail"] = mainOut && lastUnit && mainOut.endPage === signaturesPage
      ? { page: signaturesPage, top: lastUnit.page === signaturesPage ? lastUnit.top : FRESH_TOP, bottom: y }
      : null;
    y -= between(SIGNATURE.gap, mainTight);
    const translatedSignatureTitle = bi
      ? (party: ContractPdfParty) => label(
          input.exclusiveRepresentation && party.role === "agent" ? "role.provider"
            : input.exclusiveRepresentation && party.role === "seller" ? "role.beneficiary"
              : party.role === "landlord" ? "role.landlord.signature" : party.role === "tenant" ? "role.tenant.signature" : `role.${party.role}`,
        ).toLocaleUpperCase(bi.language)
      : undefined;
    // La bilingv, un singur titlu, în ambele limbi, pe un singur rând: înălțimea secțiunii rămâne aceeași.
    const title = bi ? `SEMNĂTURI / ${label("signatures").toLocaleUpperCase(bi.language)}` : "SEMNĂTURI";
    const titleWidth = bold.widthOfTextAtSize(title, SIGNATURES_TITLE_SIZE);
    put(title, {
      x: MARGIN, y: y - SIGNATURES_TITLE_SIZE, font: bold, color: NAVY,
      size: titleWidth > contentWidth ? SIGNATURES_TITLE_SIZE * contentWidth / titleWidth : SIGNATURES_TITLE_SIZE,
    });
    y -= SIGNATURES_TITLE_SIZE * 1.5 + between(SIGNATURE.titleGap, mainTight);
    if (signaturesTogether) {
      drawSignatureSlots(slots, mainTight, signatureTitle, signatureName, (slot) => slotMarks.push(slot), translatedSignatureTitle);
    } else {
      // Mai multe părți decât încap pe o pagină: rândurile curg pe pagini, fără suprapuneri.
      for (let start = 0; start < slots.length; start += 2) {
        if (!fitsHere(rowHeight(0))) { newPage(); y -= between(SIGNATURE.gap, 0); }
        drawSignatureSlots(slots.slice(start, start + 2), 0, signatureTitle, signatureName, (slot) => slotMarks.push(slot), translatedSignatureTitle);
      }
    }
    const signaturesMark = { page: signaturesPage, top: signaturesTop, bottom: y };

    /* Nota GDPR: anexă, pe pagina ei, cu semnăturile de primire pe pagina textului ei */
    let noticeOut: Outcome | null = null;
    let noticeMark: ContractPdfDetail["notice"] = null;
    if (input.gdprNotice) {
      newPage();
      const firstPage = pageNo;
      const tight = plans.notice.tight;
      if (bi) {
        y -= 6;
        const rows = (bi.gdprNotice ?? input.gdprNotice.body.split(/\r?\n/).map((ro) => ({ ro, translated: "" }))).slice();
        const dropBlanks = () => { while (rows.length && !rows[rows.length - 1]!.ro.trim()) rows.pop(); };
        dropBlanks();
        if (rows[rows.length - 1]?.ro.trim() === RECEIPT) rows.pop();
        dropBlanks();
        const headingIndex = rows.findIndex((row) => row.ro.trim());
        beginSection(plans.notice, (value) => isHeading(value) || isPoint(value));
        rows.forEach((row, index) => {
          if (index < headingIndex) return;
          if (index === headingIndex) pair(row.ro, row.translated, { size: 11, font: bold, color: NAVY, gap: 8 });
          else pair(row.ro, row.translated, { size: 9, gap: row.ro.trim() ? 2 : 0 });
        });
      } else {
        y -= 18;
        const noticeBody = input.gdprNotice.body.trim().endsWith(RECEIPT)
          ? input.gdprNotice.body.trim().slice(0, -RECEIPT.length).trimEnd()
          : input.gdprNotice.body.trim();
        const [heading, ...rest] = noticeBody.split(/\r?\n/);
        beginSection(plans.notice, (value) => isHeading(value) || isPoint(value));
        const id = open("text", true, 1, 0);
        const top = y;
        text(heading ?? "", { size: 12, font: bold, color: NAVY, gap: 8 });
        const unit = units[id];
        if (unit) { unit.hard = top - y; unit.lines = Math.round((top - y - 8) / 18); }
        for (const line of rest) paragraph(line, 9.5);
      }
      noticeOut = endSection();
      // Confirmarea de primire și semnăturile rămân împreună.
      if (!fitsHere(noticeHeight(tight))) { newPage(); y -= 14; }
      y -= between(SIGNATURE.receiptAbove, tight);
      const receipt = { page: pageNo, top: y, bottom: 0 };
      if (bi) pair(RECEIPT, label("gdprReceipt"), { size: 10, font: bold });
      else text(RECEIPT, { size: 10, font: bold });
      receipt.bottom = y;
      y -= between(SIGNATURE.receiptBelow, tight);
      const noticeSlots: ContractPdfSlotParts[] = [];
      drawSignatureSlots(
        input.gdprNotice.signers, tight, (party) => party.roleLabel.toUpperCase(), (party) => party.fullName, (slot) => noticeSlots.push(slot),
        bi ? (party) => label(`role.${party.role}`).toLocaleUpperCase(bi.language) : undefined,
      );
      noticeMark = { firstPage, closing: closingOf(noticeOut, plans.notice), receipt, slots: noticeSlots };
    }

    return {
      main: mainOut, notice: noticeOut,
      marks: {
        tail, signatures: signaturesMark, slots: slotMarks, closing: mainOut && signaturesTogether ? closingOf(mainOut, plans.main) : null,
        notice: noticeMark, texts, rows: rowMarks, tables: tableMarks, pages: pageNo + 1,
      },
    };
  };

  /* CR3: întâi se alege așezarea, fără să se deseneze nimic; apoi documentul se desenează o singură dată. */
  const pageHeight = FRESH_TOP - FLOOR;
  const plans: Plans = { main: PLAIN, notice: PLAIN };
  if (signaturesTogether) {
    plans.main = solveSection(input.inventory ? "inventory" : "text", signaturesHeight, pageHeight, (plan) => flow({ main: plan, notice: PLAIN }, true).main!);
  }
  if (input.gdprNotice && FRESH_TOP - noticeHeight(1) >= FLOOR) {
    plans.notice = solveSection("text", noticeHeight, pageHeight, (plan) => flow({ main: plans.main, notice: plan }, true).notice!);
  }
  const { marks } = flow(plans, false);

  /* Numerotare pagini */
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const numbering = `Pagina ${i + 1} din ${pages.length}`;
    const footerLabel = bi ? `${numbering} / ${fill(bi.labels["page"] ?? "", String(i + 1), String(pages.length))}` : numbering;
    const w = regular.widthOfTextAtSize(footerLabel, 8);
    const agencyFooter = [
      input.agency.name,
      input.agency.phone ? `Tel: ${input.agency.phone}` : null,
      input.agency.email ? `Email: ${input.agency.email}` : null,
      input.agency.website,
    ]
      .filter(Boolean)
      .join(" | ");
    p.drawText(agencyFooter, { x: MARGIN, y: MARGIN - 22, size: 7, font: regular, color: MUTED });
    p.drawText(footerLabel, {
      x: width - MARGIN - w,
      y: MARGIN - 22,
      size: 8,
      font: regular,
      color: MUTED,
    });
  });

  return {
    bytes: await doc.save(),
    layout: {
      pageCount: pages.length, tail: marks.tail, signatures: marks.signatures, floor: FLOOR,
      slots: marks.slots.map(({ page, x, top, bottom, width: slotWidth }) => ({ page, x, top, bottom, width: slotWidth })),
      ...(bi ? { rows: marks.rows, tables: marks.tables, columns: { width: biWidth, left: MARGIN, right: biRight } } : {}),
    },
    detail: { closing: marks.closing, notice: marks.notice, slots: marks.slots, texts: marks.texts, rule: RULE },
  };
}
