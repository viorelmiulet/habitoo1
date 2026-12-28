/**
 * Generare PDF pentru contracte, cu fonturi Unicode încorporate (diacritice
 * românești) și antetul agenției. Rulează exclusiv pe server, cu pdf-lib —
 * bibliotecă pură JS, compatibilă cu runtime-ul nostru.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { CONTRACT_FONT_BOLD_B64, CONTRACT_FONT_REGULAR_B64 } from "./fonts";
import type { ContractLanguageCode } from "./languages";
import type { InventoryItem } from "./templates";
import { inventoryHasLocations, inventoryPdfColumns, inventoryPdfRow } from "./inventory";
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
};

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 56;
const NAVY = rgb(0.09, 0.14, 0.27);
const GOLD = rgb(0.72, 0.56, 0.24);
const INK = rgb(0.12, 0.14, 0.18);
const MUTED = rgb(0.42, 0.45, 0.52);

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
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
  return out;
}

/** SM1: unde au ajuns pe pagini ultimul conținut și secțiunea „SEMNĂTURI” (pagini numărate de la 0). */
export type ContractPdfLayout = {
  pageCount: number;
  /** Ultimul paragraf (sau totalul și încheierea inventarului) dinaintea semnăturilor. */
  tail: { page: number; top: number; bottom: number } | null;
  signatures: { page: number; top: number; bottom: number };
  slots: { page: number; x: number; top: number; bottom: number; width: number }[];
  /** Sub această linie începe zona subsolului. */
  floor: number;
};

/** Spațiul dintre ultimul conținut și titlul „SEMNĂTURI”. */
const SIGNATURES_GAP = 20;
const SIGNATURES_TITLE_SIZE = 13;
const SIGNATURES_TITLE_GAP = 18;
/** Înălțimea unui rând de două semnături; aceeași înainte și după semnare. */
const SIGNATURE_ROW = 150;

export async function buildContractPdf(input: ContractPdfInput): Promise<Uint8Array> {
  return (await buildContractPdfWithLayout(input)).bytes;
}

export async function buildContractPdfWithLayout(
  input: ContractPdfInput,
): Promise<{ bytes: Uint8Array; layout: ContractPdfLayout }> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);

  let regular: PDFFont;
  let bold: PDFFont;
  try {
    let regularB64 = CONTRACT_FONT_REGULAR_B64;
    let boldB64 = CONTRACT_FONT_BOLD_B64;
    if (input.secondLanguage) {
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

  const width = A4[0];
  const contentWidth = width - MARGIN * 2;
  let page: PDFPage = doc.addPage(A4);
  let y = A4[1] - MARGIN;

  const drawHeader = () => {
    page.drawRectangle({ x: MARGIN, y: A4[1] - 51, width: contentWidth, height: 1.5, color: GOLD });
  };
  const newPage = () => {
    page = doc.addPage(A4);
    y = A4[1] - MARGIN;
    drawHeader();
  };
  const ensure = (needed: number) => {
    if (y - needed < MARGIN + 24) newPage();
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
        if (line) page.drawText(line, { x: MARGIN, y: y - size, size, font, color: opts.color ?? INK });
        y -= size * 1.5;
      }
    }
    y -= opts.gap ?? 0;
  };
  /** Înălțimea pe care o ocupă `text` când nu trece pe altă pagină. */
  const textHeight = (value: string, opts: { size?: number; font?: PDFFont; gap?: number } = {}) => {
    const size = opts.size ?? 10.5;
    const font = opts.font ?? regular;
    let lines = 0;
    for (const paragraph of value.split(/\r?\n/)) {
      lines += paragraph.trim() ? wrap(paragraph, font, size, contentWidth).length : 1;
    }
    return lines * size * 1.5 + (opts.gap ?? 0);
  };
  const FLOOR = MARGIN + 24;
  const PAGE_TOP = A4[1] - MARGIN;
  const fitsHere = (height: number) => y - height >= FLOOR;
  const fitsOnFreshPage = (height: number) => PAGE_TOP - height >= FLOOR;
  const pageIndex = () => doc.getPageCount() - 1;

  /* SM1: semnăturile stau împreună, imediat după ultimul conținut. */
  const columnWidth = (contentWidth - 32) / 2;
  const signatureParties = input.rentalAgreement
    ? input.parties.filter((party) => party.role === "landlord" || party.role === "tenant")
    : input.exclusiveRepresentation
      ? input.parties.filter((party) => party.role === "agent" || party.role === "seller")
    : input.parties;
  const slots = signatureParties.length === 2 ? signatureParties : input.parties;
  const signatureRows = Math.max(1, Math.ceil(slots.length / 2));
  const signaturesHeight =
    SIGNATURES_GAP + SIGNATURES_TITLE_SIZE * 1.5 + SIGNATURES_TITLE_GAP + signatureRows * SIGNATURE_ROW;
  const signaturesTogether = fitsOnFreshPage(signaturesHeight);
  let tailMark: ContractPdfLayout["tail"] = null;
  /**
   * Ultimul element dinaintea semnăturilor: rămâne pe loc dacă încap și ele,
   * altfel trece cu ele pe pagina următoare, ca pagina să nu aibă doar semnături.
   */
  const drawTail = (height: number, draw: () => void) => {
    const together = height + signaturesHeight;
    if (signaturesTogether && !fitsHere(together) && fitsOnFreshPage(together)) newPage();
    const startPage = pageIndex();
    const top = y;
    draw();
    tailMark = pageIndex() === startPage ? { page: startPage, top, bottom: y } : { page: pageIndex(), top: PAGE_TOP, bottom: y };
  };

  /* Antet agenție */
  let headerBottom = y;
  if (input.logo) {
    try {
      const image = input.logo.mime.includes("png")
        ? await doc.embedPng(input.logo.bytes)
        : await doc.embedJpg(input.logo.bytes);
      const scaled = image.scaleToFit(120, 48);
      page.drawImage(image, {
        x: MARGIN,
        y: y - scaled.height,
        width: scaled.width,
        height: scaled.height,
      });
      headerBottom = y - scaled.height;
    } catch {
      /* logo invalid — antetul rămâne text */
    }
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
    page.drawText(line, {
      x: width - MARGIN - w,
      y: ay - size,
      size,
      font: regular,
      color: MUTED,
    });
    ay -= size * 1.45;
  }

  y = Math.min(headerBottom, ay) - 14;
  page.drawRectangle({ x: MARGIN, y, width: contentWidth, height: 2, color: GOLD });
  y -= 26;

  /* Titlu */
  if (input.title || input.rentalAgreement || input.exclusiveRepresentation) text((input.rentalAgreement ? "CONTRACT DE INCHIRIERE" : input.exclusiveRepresentation ? "CONTRACT DE REPREZENTARE EXCLUSIVA" : input.title).toUpperCase(), {
    size: 15,
    font: bold,
    color: NAVY,
    gap: 2,
  });
  if (input.rentalAgreement) text("(Semnat electronic)", { size: 9.5, color: MUTED, gap: 8 });
  else if (input.subtitle) text(input.subtitle, { size: 9.5, color: MUTED, gap: 8 });
  else y -= 8;

  /* Corpul contractului */
  const widths = [90, contentWidth - 190, 100];
  const tableRow = (values: string[], header: boolean) => {
    const rowFont = header ? bold : regular;
    const cells = values.map((value, i) => wrap(value, rowFont, 9, (widths[i] ?? 100) - 12));
    return { rowFont, cells, height: Math.max(26, ...cells.map((lines) => lines.length * 13 + 12)) };
  };
  const bodyBlocks = contractBodyBlocks(input.body);
  for (const [blockIndex, block] of bodyBlocks.entries()) {
    // Fără inventar, ultimul paragraf al textului este cel care însoțește semnăturile.
    const closing = !input.inventory && blockIndex === bodyBlocks.length - 1;
    if (block.type === "text") {
      if (!closing) { text(block.text, { size: 10.5, gap: 12 }); continue; }
      const paragraphs = block.text.split(/\r?\n/);
      let last = paragraphs.length - 1;
      while (last > 0 && !(paragraphs[last] ?? "").trim()) last -= 1;
      if (last > 0) text(paragraphs.slice(0, last).join("\n"), { size: 10.5 });
      const tail = paragraphs.slice(last).join("\n");
      drawTail(textHeight(tail, { size: 10.5, gap: 12 }), () => text(tail, { size: 10.5, gap: 12 }));
      continue;
    }
    const drawTableRow = (values: string[], header: boolean) => {
      const { rowFont, cells, height } = tableRow(values, header);
      ensure(height + 4);
      let x = MARGIN;
      cells.forEach((lines, i) => {
        const w = widths[i] ?? 100;
        page.drawRectangle({ x, y: y - height, width: w, height, borderColor: MUTED, borderWidth: 0.5 });
        lines.forEach((line, j) => page.drawText(line, { x: x + 6, y: y - 15 - j * 13, size: 9, font: rowFont, color: INK }));
        x += w;
      });
      y -= height;
    };
    const lastRow = block.rows.length - 1;
    block.rows.forEach((row, i) => {
      if (!closing || i !== lastRow) { drawTableRow(row, i === 0); return; }
      drawTail(tableRow(row, i === 0).height + 12, () => { drawTableRow(row, i === 0); y -= 12; });
    });
    if (!closing) y -= 12;
  }

  if (input.inventory) {
    newPage();
    y -= 18;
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
    const drawRow = (values: string[], header = false) => {
      const lineSets = values.map((value, index) =>
        wrap(value || "—", header ? bold : regular, header ? 8 : 7.7, columns[index]! - 8),
      );
      const rowHeight = Math.max(22, ...lineSets.map((lines) => lines.length * 10 + 8));
      ensure(rowHeight + 2);
      let x = MARGIN;
      page.drawRectangle({ x, y: y - rowHeight, width: contentWidth, height: rowHeight, borderColor: MUTED, borderWidth: 0.5 });
      lineSets.forEach((lines, index) => {
        lines.forEach((line, lineIndex) => {
          page.drawText(line, {
            x: x + 4,
            y: y - 12 - lineIndex * 10,
            size: header ? 8 : 7.7,
            font: header ? bold : regular,
            color: header ? NAVY : INK,
          });
        });
        x += columns[index]!;
        if (index < columns.length - 1) {
          page.drawLine({ start: { x, y }, end: { x, y: y - rowHeight }, thickness: 0.5, color: MUTED });
        }
      });
      y -= rowHeight;
    };
    drawRow(labels, true);
    input.inventory.items.forEach((item) =>
      drawRow(inventoryPdfRow(item, withLocation)),
    );
    const total = `Total articole inventariate: ${input.inventory.items.length}`;
    const closingText =
      "Prezentul inventar a fost intocmit in 2 (doua) exemplare, cate unul pentru fiecare parte, si face parte integranta din contractul de inchiriere.";
    // Totalul și textul de încheiere însoțesc semnăturile.
    drawTail(
      14 + textHeight(total, { size: 9.5, font: bold, gap: 4 }) + textHeight(closingText, { size: 9.5, gap: 8 }),
      () => {
        y -= 14;
        text(total, { size: 9.5, font: bold, gap: 4 });
        text(closingText, { size: 9.5, gap: 8 });
      },
    );
  }

  const drawSignatureSlots = async (
    list: ContractPdfParty[],
    titleFor: (party: ContractPdfParty) => string,
    nameFor: (party: ContractPdfParty) => string,
    onSlot?: (slot: ContractPdfLayout["slots"][number]) => void,
  ) => {
  for (const [index, party] of list.entries()) {
    const x = MARGIN + (index % 2) * (columnWidth + 32);
    const top = y - Math.floor(index / 2) * SIGNATURE_ROW;
    onSlot?.({ page: pageIndex(), x, top, bottom: top - SIGNATURE_ROW, width: columnWidth });
    const roleTitle = titleFor(party);
    page.drawText(roleTitle, { x, y: top, size: 10.5, font: bold, color: NAVY });
    page.drawText(nameFor(party), { x, y: top - 18, size: 9, font: regular, color: INK });

    if (party.signature) {
      try {
        const clean = party.signature.pngBase64.replace(/^data:image\/\w+;base64,/, "");
        const png = await doc.embedPng(Buffer.from(clean, "base64"));
        const scaled = png.scaleToFit(180, 60);
        page.drawImage(png, {
          x,
          y: top - 32 - scaled.height,
          width: scaled.width,
          height: scaled.height,
        });
      } catch {
        /* semnătură ilizibilă — rămâne dovada text */
      }
      page.drawRectangle({ x, y: top - 98, width: columnWidth, height: 0.8, color: MUTED });
      const proof = [
        `Semnat electronic olograf la ${new Date(party.signature.signedAt).toLocaleString("ro-RO")}`,
        party.signature.ip ? `IP ${party.signature.ip}` : null,
      ]
        .filter(Boolean)
        .join(" · ");
      for (const [lineIndex, line] of wrap(proof, regular, 7, columnWidth).entries()) {
        page.drawText(line, { x, y: top - 112 - lineIndex * 9, size: 7, font: regular, color: MUTED });
      }
    } else {
      page.drawRectangle({ x, y: top - 98, width: columnWidth, height: 0.8, color: MUTED });
      page.drawText("Semnătura", { x, y: top - 112, size: 7.5, font: regular, color: MUTED });
    }
  }

    y -= Math.ceil(list.length / 2) * SIGNATURE_ROW;
  };

  /* Semnături: imediat după ultimul conținut, toate pe aceeași pagină */
  const slotMarks: ContractPdfLayout["slots"] = [];
  const signatureTitle = (party: ContractPdfParty) => input.exclusiveRepresentation && party.role === "agent"
      ? "PRESTATOR"
      : input.exclusiveRepresentation && party.role === "seller"
        ? "BENEFICIAR"
        : party.role === "landlord" ? "PROPRIETAR" : party.role === "tenant" ? "CHIRIAS" : party.roleLabel.toUpperCase();
  const signatureName = (party: ContractPdfParty) =>
    input.exclusiveRepresentation && party.role === "agent" ? (input.agency.legalName || input.agency.name) : party.fullName;
  if (!fitsHere(signaturesTogether ? signaturesHeight : SIGNATURES_GAP + SIGNATURES_TITLE_SIZE * 1.5 + SIGNATURES_TITLE_GAP + SIGNATURE_ROW)) newPage();
  const signaturesPage = pageIndex();
  const signaturesTop = y;
  y -= SIGNATURES_GAP;
  text("SEMNĂTURI", { size: SIGNATURES_TITLE_SIZE, font: bold, color: NAVY, gap: SIGNATURES_TITLE_GAP });
  if (signaturesTogether) {
    await drawSignatureSlots(slots, signatureTitle, signatureName, (slot) => slotMarks.push(slot));
  } else {
    // Mai multe părți decât încap pe o pagină: rândurile curg pe pagini, fără suprapuneri.
    for (let start = 0; start < slots.length; start += 2) {
      if (!fitsHere(SIGNATURE_ROW)) { newPage(); y -= SIGNATURES_GAP; }
      await drawSignatureSlots(slots.slice(start, start + 2), signatureTitle, signatureName, (slot) => slotMarks.push(slot));
    }
  }
  const signaturesMark = { page: signaturesPage, top: signaturesTop, bottom: y };

  if (input.gdprNotice) {
    newPage();
    y -= 18;
    const RECEIPT = "Am primit un exemplar al acestei note.";
    const noticeBody = input.gdprNotice.body.trim().endsWith(RECEIPT)
      ? input.gdprNotice.body.trim().slice(0, -RECEIPT.length).trimEnd()
      : input.gdprNotice.body.trim();
    const [heading, ...rest] = noticeBody.split(/\r?\n/);
    text(heading ?? "", { size: 12, font: bold, color: NAVY, gap: 8 });
    text(rest.join("\n"), { size: 9.5, gap: 12 });
    ensure(40);
    text(RECEIPT, { size: 10, font: bold, gap: 16 });
    ensure(150);
    await drawSignatureSlots(input.gdprNotice.signers, (party) => party.roleLabel.toUpperCase(), (party) => party.fullName);
  }

  /* Numerotare pagini */
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const label = `Pagina ${i + 1} din ${pages.length}`;
    const w = regular.widthOfTextAtSize(label, 8);
    const agencyFooter = [
      input.agency.name,
      input.agency.phone ? `Tel: ${input.agency.phone}` : null,
      input.agency.email ? `Email: ${input.agency.email}` : null,
      input.agency.website,
    ]
      .filter(Boolean)
      .join(" | ");
    p.drawText(agencyFooter, { x: MARGIN, y: MARGIN - 22, size: 7, font: regular, color: MUTED });
    p.drawText(label, {
      x: width - MARGIN - w,
      y: MARGIN - 22,
      size: 8,
      font: regular,
      color: MUTED,
    });
  });

  return {
    bytes: await doc.save(),
    layout: { pageCount: pages.length, tail: tailMark, signatures: signaturesMark, slots: slotMarks, floor: FLOOR },
  };
}
