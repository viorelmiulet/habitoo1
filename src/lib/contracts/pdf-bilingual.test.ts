// BI3: PDF-ul bilingv pe două coloane. Toate datele sunt fictive, iar AI-ul este simulat.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { ContractBilingualError, contractBilingual, translatedPrintedNumber, translatedSubtitle, type ContractPdfTranslation } from "./bilingual";
import { GDPR_NOTICE_STANDARD_BODY } from "./gdpr-notice";
import type { ContractLanguageCode } from "./languages";
import { buildContractPdfWithLayout, type ContractPdfInput, type ContractPdfLayout, type ContractPdfParty } from "./pdf.server";
import { STANDARD_CONTRACT_TEMPLATES } from "./standard-templates";
import { contractTemplateVars } from "./template-vars";
import { CONTRACT_KINDS, DEFAULT_INVENTORY_ITEMS, type ContractKind, type InventoryItem } from "./templates";
import {
  MarkerBook, markedExclusiveRepresentation, markedGdprNotice, markedRentalAgreement, markedTemplate, type MarkedText,
} from "./translation-markers";
import { prevalenceClause, translateContractDocument, type ContractTranslation, type TranslationDeps } from "./translation";

const OUT = process.env["BI3_OUT"];
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const FRESH_TOP = 841.89 - 56 - 18;

const ANA = { fullName: "Ana Exemplu", cnp: "9000000000001", idSeries: "ZX", idNumber: "900001", idIssuer: "SPCLEP Orasul Test", idIssuedOn: "17.03.2021", address: "Str. Fictiva nr. 7, Orasul Test", phone: "0700 000 001", email: "ana@exemplu.test", citizenship: "română", docType: "ci" };
const ION = { ...ANA, fullName: "Ion Fictiv", cnp: "9000000000002", idSeries: "ZY", idNumber: "900002", address: "Aleea Inventata nr. 9, Satul Demo", phone: "0700 000 002", email: "ion@exemplu.test" };
const ORG = {
  name: "Agentia Demo", legal_name: "Agentia Demo Imobiliare SRL", cui: "RO99000001", trade_registry_number: "J00/999/2020",
  material_address: "Bd. Inventat nr. 3, Orasul Test", phone: "0700 000 009", email: "contact@agentiademo.test",
  legal_representative: "Maria Inventata", legal_representative_title: "administrator",
};
const agency = { name: ORG.name, legalName: ORG.legal_name, phone: ORG.phone, email: ORG.email };
const ADDRESS = "Str. Nicaieri nr. 11";

/* „Traducători” simulați: păstrează marcajele, numerele și literele de punct. */
const GREEK: Record<string, string> = { a: "α", b: "β", c: "κ", d: "δ", e: "ε", f: "φ", g: "γ", h: "η", i: "ι", j: "ξ", k: "κ", l: "λ", m: "μ", n: "ν", o: "ο", p: "π", q: "θ", r: "ρ", s: "σ", t: "τ", u: "υ", v: "ω", w: "ψ", x: "χ", y: "ύ", z: "ζ", ă: "ά", â: "ώ", î: "ί", ș: "ς", ț: "έ" };
const UKRAINIAN: Record<string, string> = { a: "а", b: "б", c: "ц", d: "д", e: "е", f: "ф", g: "г", h: "х", i: "і", j: "ж", k: "к", l: "л", m: "м", n: "н", o: "о", p: "п", q: "ґ", r: "р", s: "с", t: "т", u: "у", v: "в", w: "щ", x: "ї", y: "и", z: "з", ă: "є", â: "я", î: "ї", ș: "ш", ț: "ч" };
const kept = (token: string) => {
  const letters = token.replace(/[^\p{L}]/gu, "");
  return /\[\[|\d|\||_/.test(token) || /^[IVXLC]+$/.test(letters) || /(?<![\p{L}\p{N}])[a-z]\)/u.test(token) || letters === "";
};
const perToken = (text: string, change: (token: string) => string) =>
  text.split(/(\s+)/).map((token, index) => (index % 2 === 1 || kept(token) ? token : change(token))).join("");
const transliterate = (map: Record<string, string>) => (text: string) => perToken(text, (token) =>
  [...token].map((char) => {
    const lower = map[char.toLowerCase()];
    return lower === undefined ? char : char === char.toLowerCase() ? lower : lower.toUpperCase();
  }).join(""));
const FAKE: Partial<Record<ContractLanguageCode, (text: string) => string>> = {
  en: (text) => (text.startsWith("|") ? text.split("|").map((cell) => (cell.trim() ? ` ${cell.trim()} ~en ` : cell)).join("|") : `${text} ~en`),
  // Mult mai lung decât originalul.
  de: (text) => perToken(text, (token) => (/^\p{L}{4,}$/u.test(token) ? `${token}ungs${token.toLowerCase()}heit` : token)),
  el: transliterate(GREEK),
  uk: transliterate(UKRAINIAN),
};
function fakeDeps(): TranslationDeps {
  return {
    async ai(request) {
      const change = FAKE[request.language]!;
      return JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(request.user) as Record<string, string>).map(([key, text]) => [key, change(text)])));
    },
    hash: async (text) => createHash("sha256").update(text).digest("hex"),
    cacheGet: async () => null,
    cachePut: async () => undefined,
  };
}

const pdfParty = (role: string, roleLabel: string, fullName: string, signed: boolean): ContractPdfParty => ({
  role, roleLabel, fullName, details: [],
  signature: signed ? { pngBase64: PNG, signedAt: "2026-01-15T10:00:00.000Z", ip: "192.0.2.10", userAgent: "test" } : null,
});

type Case = {
  /** Textul salvat pe contract, cu numărul tipărit pus de baza de date. */
  body: string;
  marked: MarkedText; book: MarkerBook; gdpr: MarkedText | null; items: InventoryItem[] | null;
  input: (signed: boolean) => ContractPdfInput;
};
/** Ce face baza de date la salvare: pune numărul tipărit în text. */
const numbered = (text: string) => text
  .replaceAll("{{contract.serie_numar}}", "seria CM nr. 150").replaceAll("{{contract.serie}}", "CM")
  .replaceAll("{{contract.numar}}", "150").replaceAll("{{contract.numar_intern}}", "");

function contractCase(kind: ContractKind): Case {
  const book = new MarkerBook();
  if (kind === "rent_agreement") {
    const marked = markedRentalAgreement({
      signingDate: "15.01.2026", landlord: { ...ANA, role: "landlord" }, tenant: { ...ION, role: "tenant" }, rooms: 2,
      propertyAddress: ADDRESS, destination: "locuinta", durationMonths: 12, startDate: "01.02.2026", rent: 4321, currency: "EUR", deposit: 4321,
    } as never, book);
    const items: InventoryItem[] = [
      ...DEFAULT_INVENTORY_ITEMS.slice(0, 6).map((item) => ({ ...item, condition: "Nou" as const })),
      { name: "Lampadar din sufragerie", quantity: 2, condition: "Uzata", notes: "usor zgariat pe picior" },
    ];
    return {
      body: numbered(marked.ro), marked, book, gdpr: null, items,
      input: (signed) => ({
        title: "Contract de închiriere", body: numbered(marked.ro), agency, rentalAgreement: true,
        parties: [pdfParty("landlord", "Proprietar", ANA.fullName, signed), pdfParty("tenant", "Chiriaș", ION.fullName, signed)],
        inventory: { propertyAddress: ADDRESS, handoverDate: "01.02.2026", items },
      }),
    };
  }
  const client = { ...ANA, role: kind === "exclusive_representation" ? "seller" : kind === "loan_for_use" ? "lender" : "client" };
  const parties = kind === "loan_for_use" ? [client, { ...ION, role: "borrower" }] : [client];
  const vars = contractTemplateVars({
    kind, org: ORG, profile: { full_name: ION.fullName, phone: ION.phone, email: ION.email },
    property: { title: "Apartament de proba", reference: "HB-TEST-77", address: ADDRESS, city: "Orasul Test", county: "Judetul Demo", surface: 54, rooms: 2, price: 98765, property_type: "apartment" },
    client, parties, price: 98765, currency: "EUR", commission: "2% din pretul tranzactiei", durationMonths: 6,
    fields: {
      locality: "Orasul Test", copies: 2, clientCapacity: "vânzător", transactionType: "vânzare", commissionPaymentMoment: "semnarea antecontractului",
      protectionMonths: 12, usePurpose: "sediu social", durationText: "pe o perioada de 2 ani", startDate: "01.02.2026", viewingDate: "20.01.2026",
    },
    viewingProperties: kind === "viewing" ? [
      { reference: "HB-TEST-77", address: ADDRESS, price: 98765, currency: "EUR" },
      { reference: "HB-TEST-78", address: "Aleea Plasmuita nr. 2", price: 87000, currency: "EUR" },
    ] : [],
  });
  const gdpr = kind === "loan_for_use" ? null : markedGdprNotice(GDPR_NOTICE_STANDARD_BODY, vars, book);
  const marked = kind === "exclusive_representation"
    ? markedExclusiveRepresentation({
        agencyLegalName: ORG.legal_name, agencyAddress: ORG.material_address, tradeRegistryNumber: ORG.trade_registry_number, agencyCui: ORG.cui,
        legalRepresentative: ORG.legal_representative, legalRepresentativeTitle: ORG.legal_representative_title, beneficiary: client,
        locality: "Orasul Test", street: "Nicaieri", streetNumber: "11", county: "Judetul Demo", rooms: 2, layout: "decomandat", floor: 3,
        comfort: "1", bathrooms: 1, balconies: 1, usableSurface: 54, price: 98765, currency: "EUR", negotiable: "DA", commission: 2, durationMonths: 6,
      } as never, book)
    : markedTemplate(STANDARD_CONTRACT_TEMPLATES.find((item) => item.kind === kind)!.body, vars, book);
  const signers = (signed: boolean) => kind === "loan_for_use"
    ? [pdfParty("lender", "Comodant", ANA.fullName, signed), pdfParty("borrower", "Comodatar", ION.fullName, signed)]
    : [pdfParty("agent", "Agent", ION.fullName, signed), pdfParty(client.role, kind === "exclusive_representation" ? "Vânzător / Proprietar" : "Client", ANA.fullName, signed)];
  return {
    body: numbered(marked.ro), marked, book, gdpr, items: null,
    input: (signed) => {
      const list = signers(signed);
      return {
        title: kind === "exclusive_representation" ? "Contract de reprezentare exclusivă" : "", body: numbered(marked.ro), agency, parties: list,
        ...(kind === "exclusive_representation" ? { exclusiveRepresentation: true, subtitle: "seria CM nr. 150 / 15.01.2026" } : {}),
        gdprNotice: gdpr ? { body: gdpr.ro, signers: list.filter((party) => party.role !== "agent") } : null,
      };
    },
  };
}

async function translated(item: Case, language: ContractLanguageCode): Promise<ContractTranslation> {
  return translateContractDocument(
    { language, book: item.book, body: item.marked, gdprNotice: item.gdpr, inventory: item.items ? { items: item.items } : null }, fakeDeps());
}
/** Aceeași cale ca `renderAndStorePdf`: traducerea se citește din datele contractului. */
function stored(item: Case, translation: unknown, language: ContractLanguageCode | null = null): ContractPdfTranslation | null {
  return contractBilingual({
    data: { ...(language ? { secondLanguage: language } : {}), ...(translation === undefined ? {} : { translation }) },
    body: item.body, gdprBody: item.gdpr?.ro ?? null, inventoryItems: item.items,
  });
}
async function build(name: string, input: ContractPdfInput) {
  const result = await buildContractPdfWithLayout(input);
  if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/${name}.pdf`, result.bytes); }
  expect((await PDFDocument.load(result.bytes)).getPageCount()).toBe(result.layout.pageCount);
  return result.layout;
}

const squash = (text: string) => text.replace(/\s+/g, "");
const isText = (ro: string) => ro.trim() !== "" && !ro.trim().startsWith("|");

/** Fiecare paragraf are perechea lui la aceeași înălțime; nimic pierdut, nimic suprapus. */
function expectColumns(layout: ContractPdfLayout) {
  const { rows, columns } = layout;
  expect(rows && columns).toBeTruthy();
  for (const row of rows!) {
    expect(squash(row.left.map((line) => line.text).join(""))).toBe(squash(row.ro));
    expect(squash(row.right.map((line) => line.text).join(""))).toBe(squash(row.translated));
    // Perechea începe la aceeași înălțime, pe aceeași pagină.
    expect(row.left[0]).toMatchObject({ page: row.page, x: columns!.left });
    expect(row.right[0]).toMatchObject({ page: row.left[0]!.page, x: columns!.right, y: row.left[0]!.y });
    for (const line of [...row.left, ...row.right]) {
      expect(line.width).toBeLessThanOrEqual(columns!.width + 0.01);
      expect(line.y).toBeGreaterThanOrEqual(layout.floor);
    }
  }
  // Nicio linie peste alta: pe fiecare pagină și coloană, liniile coboară cu cel puțin înălțimea literei.
  for (const side of ["left", "right"] as const) {
    const lines = rows!.flatMap((row) => row[side]);
    lines.forEach((line, index) => {
      const previous = lines[index - 1];
      if (!previous) return;
      if (previous.page === line.page) expect(previous.y - line.y).toBeGreaterThanOrEqual(9);
      else expect(line.page).toBeGreaterThan(previous.page);
    });
  }
  // Rândul următor începe sub cel mai lung dintre cele două paragrafe.
  rows!.forEach((row, index) => {
    const next = rows![index + 1];
    if (next && next.page === row.endPage) expect(next.top).toBeLessThanOrEqual(row.bottom + 0.001);
  });
}
function expectSignaturesWithTail(layout: ContractPdfLayout) {
  expect(layout.tail).not.toBeNull();
  expect(layout.signatures.page).toBe(layout.tail!.page);
  expect(layout.signatures.top).toBeCloseTo(layout.tail!.bottom, 5);
  expect(layout.slots).toHaveLength(2);
  for (const slot of layout.slots) {
    expect(slot.page).toBe(layout.signatures.page);
    expect(slot.bottom).toBeGreaterThanOrEqual(layout.floor);
  }
}

describe.each(CONTRACT_KINDS)("BI3: %s pe două coloane", (kind) => {
  it("fiecare paragraf și perechea lui apar în PDF, la aceeași înălțime, cu un singur set de semnături", async () => {
    const item = contractCase(kind);
    const translation = await translated(item, "en");
    const pdfTranslation = stored(item, translation, "en")!;
    const layout = await build(`${kind}-en`, { ...item.input(false), translation: pdfTranslation });
    expectColumns(layout);

    // Coloana românească este exact textul salvat, urmat de clauza de prevalență.
    const romanian = [...item.body.split("\n"), "", prevalenceClause("en")];
    expect(pdfTranslation.body.map((row) => row.ro)).toEqual(romanian);
    const expected = pdfTranslation.body.filter((row) => isText(row.ro));
    const drawn = layout.rows!.slice(0, expected.length);
    expect(drawn.map((row) => row.ro)).toEqual(expected.map((row) => row.ro));
    expect(drawn.map((row) => row.translated)).toEqual(expected.map((row) => row.translated));
    expect(expected.every((row) => row.translated.endsWith("~en"))).toBe(true);
    expect(pdfTranslation.body.filter((row) => row.ro.trim() && row.translated === row.ro).map((row) => row.ro.trim().startsWith("|"))).not.toContain(false);
    expect(drawn.at(-1)!.ro).toBe(prevalenceClause("en"));

    const after = layout.rows!.slice(expected.length).map((row) => row.ro);
    if (item.gdpr) {
      // Nota GDPR: pe pagina ei, fiecare rând cu perechea lui, apoi confirmarea de primire.
      const notice = pdfTranslation.gdprNotice!.filter((row) => isText(row.ro)).map((row) => row.ro);
      expect(after).toEqual(notice);
      const first = layout.rows![expected.length]!;
      expect(first.page).toBeGreaterThan(layout.signatures.page);
      expect(first.top).toBeCloseTo(FRESH_TOP - 6, 5);
    }
    if (item.items) {
      // Inventarul: titlu, introducere, total și încheiere pe două coloane; tabelul o singură dată.
      expect(after).toHaveLength(4);
      expect(layout.tables).toHaveLength(item.items.length + 1);
      expect(layout.tables![0]!.cells.map((cell) => [cell.main.join(" "), cell.sub.join(" ")])).toEqual([
        ["Denumire", "Denumire ~en"], ["Cant.", "Cant. ~en"], ["Stare", "Stare ~en"], ["Observatii", "Observatii ~en"],
      ]);
      const last = layout.tables!.at(-1)!.cells;
      expect(squash(last[0]!.main.join(""))).toBe(squash("Lampadar din sufragerie"));
      expect(squash(last[0]!.sub.join(""))).toBe(squash("Lampadar din sufragerie ~en"));
      // Cantitatea nu se dublează.
      expect(last[1]).toEqual({ main: ["2"], sub: [] });
      expect(last[2]!.sub.join(" ")).toBe("Uzata ~en");
      expect(layout.tables![1]!.page).toBe(layout.signatures.page);
    }
    if (kind === "viewing") {
      // Tabelul de vizionare: un singur tabel, antet în ambele limbi, datele o singură dată.
      expect(layout.tables).toHaveLength(3);
      expect(layout.tables![0]!.cells.map((cell) => cell.sub.join(" "))).toEqual(["Referință ~en", "Adresă ~en", "Preț ~en"]);
      expect(layout.tables![1]!.cells.map((cell) => cell.sub)).toEqual([[], [], []]);
      expect(layout.tables![1]!.cells[0]!.main).toEqual(["HB-TEST-77"]);
    }
    expectSignaturesWithTail(layout);
  });

  it("paginația și locul semnăturilor nu se schimbă după semnare", async () => {
    const item = contractCase(kind);
    const translation = stored(item, await translated(item, "en"), "en")!;
    const before = await build(`${kind}-nesemnat`, { ...item.input(false), translation });
    const after = await build(`${kind}-semnat`, { ...item.input(true), translation });
    expect(after.pageCount).toBe(before.pageCount);
    expect(after.signatures).toEqual(before.signatures);
    expect(after.slots).toEqual(before.slots);
    expect(after.tail).toEqual(before.tail);
    expect(after.rows!.map((row) => [row.page, row.top])).toEqual(before.rows!.map((row) => [row.page, row.top]));
  });
});

describe("BI3: paragrafe lungi și titluri", () => {
  const plain = (body: string): Case => ({
    body, marked: { ro: body, marked: body }, book: new MarkerBook(), gdpr: null, items: null,
    input: (signed) => ({ title: "", body, agency, parties: [pdfParty("agent", "Agent", ION.fullName, signed), pdfParty("client", "Client", ANA.fullName, signed)] }),
  });
  const sentence = (index: number) => `Propozitia fictiva numarul ${index} descrie o obligatie inventata a partilor, fara nicio legatura cu un contract real.`;

  it("traducere mult mai lungă și paragraf mai lung decât o pagină: nimic pierdut sau suprapus", async () => {
    const giant = Array.from({ length: 90 }, (_unused, index) => sentence(index + 1)).join(" ");
    const item = plain(`CONTRACT FICTIV\n\nArt. 1. Obiect\n${sentence(0)}\n${giant}\nUn paragraf scurt dupa cel lung.`);
    const translation = stored(item, await translated(item, "de"), "de")!;
    const layout = await build("lung-de", { ...item.input(false), translation });
    expectColumns(layout);
    const row = layout.rows!.find((mark) => mark.ro === giant)!;
    // Traducerea este mult mai lungă, iar paragraful trece pe paginile următoare, în ambele coloane.
    expect(row.translated.length).toBeGreaterThan(giant.length * 1.8);
    expect(row.right.length).toBeGreaterThan(row.left.length * 1.5);
    expect(row.endPage).toBeGreaterThan(row.page + 1);
    expect(new Set(row.left.map((line) => line.page)).size).toBeGreaterThan(1);
    expect(new Set(row.right.map((line) => line.page)).size).toBeGreaterThan(2);
    expectSignaturesWithTail(layout);
  });

  it("un cuvânt mai lat decât coloana se rupe, fără să intre în coloana vecină", async () => {
    const item = plain(`Adresa de corespondenta este ${"x".repeat(80)}@exemplu.test, pentru notificari.`);
    const layout = await build("cuvant-lung", { ...item.input(false), translation: stored(item, await translated(item, "en"), "en")! });
    expectColumns(layout);
    expect(layout.rows![0]!.left.length).toBeGreaterThan(2);
  });

  it("titlurile de capitol nu rămân singure la finalul paginii", async () => {
    let moved = 0;
    for (let count = 34; count <= 52; count += 1) {
      const filler = Array.from({ length: count }, (_unused, index) => `Rand fictiv ${index + 1}.`).join("\n");
      const item = plain(`${filler}\nCAPITOLUL DOI\n\n${sentence(1)} ${sentence(2)}\n${sentence(3)}`);
      const layout = (await buildContractPdfWithLayout({ ...item.input(false), translation: stored(item, await translated(item, "en"), "en")! })).layout;
      const index = layout.rows!.findIndex((row) => row.ro === "CAPITOLUL DOI");
      const heading = layout.rows![index]!;
      const next = layout.rows![index + 1]!;
      expect({ count, page: next.page }).toEqual({ count, page: heading.endPage });
      // Sub titlu rămân cel puțin două linii ale textului.
      expect(next.left.filter((line) => line.page === heading.page).length).toBeGreaterThanOrEqual(2);
      if (heading.page > 0 && Math.abs(heading.top - FRESH_TOP) < 0.001) moved += 1;
    }
    // Cel puțin o dată titlul a trecut pe pagina următoare împreună cu textul lui.
    expect(moved).toBeGreaterThan(0);
  });
});

describe("BI3: limbi verificate și ca imagine", () => {
  it.each([["el", "rent_agreement"], ["en", "rent_agreement"], ["de", "viewing"], ["uk", "viewing"], ["uk", "exclusive_representation"]] as const)(
    "%s, %s: textele din ambele limbi sunt întregi, iar textele fixe sunt în ambele limbi", async (language, kind) => {
      const item = contractCase(kind);
      const translation = stored(item, await translated(item, language), language)!;
      const layout = await build(`imagine-${kind}-${language}`, {
        ...item.input(true), translation: { ...translation, subtitle: translatedSubtitle(translation.labels, { kind, printedNumber: "seria CM nr. 150", signingDate: "15.01.2026" }) },
      });
      expectColumns(layout);
      expectSignaturesWithTail(layout);
      if (language === "el") expect(layout.rows!.some((row) => /[\u0370-\u03ff]{4}/.test(row.right[0]!.text))).toBe(true);
      if (language === "uk") expect(layout.rows!.some((row) => /[\u0400-\u04ff]{4}/.test(row.right[0]!.text))).toBe(true);
    });
});

describe("BI3: contract doar în română", () => {
  it("are aceeași așezare ca acum și nicio coloană", async () => {
    for (const kind of CONTRACT_KINDS) {
      const item = contractCase(kind);
      expect(stored(item, undefined)).toBeNull();
      const plainLayout = (await buildContractPdfWithLayout(item.input(false))).layout;
      const explicit = (await buildContractPdfWithLayout({ ...item.input(false), translation: null })).layout;
      expect(explicit).toEqual(plainLayout);
      expect(Object.keys(plainLayout).sort()).toEqual(["floor", "pageCount", "signatures", "slots", "tail"]);
    }
  });

  it("generatorul păstrează neschimbat codul așezării românești", () => {
    const source = readFileSync(new URL("./pdf.server.ts", import.meta.url), "utf8");
    // Aceleași mărimi și texte ca înainte de BI3 pe calea fără traducere.
    for (const fragment of [
      // CR3: titlul semnăturilor și paragrafele textului au aceleași mărimi, dar se așază ca unități care pot însoți semnăturile.
      'const title = bi ? `SEMNĂTURI / ${label("signatures").toLocaleUpperCase(bi.language)}` : "SEMNĂTURI";',
      // CR7: aceeași mărime; rândurile trec prin `paragraphs`, care ține titlul cu începutul textului lui.
      'paragraphs(block.text.split(/\\r?\\n/), 10.5, bodyBlocks[blockIndex + 1]?.type === "table" ? 12 + 2 * 26 + 4 : 0);',
      "const SIGNATURES_TITLE_SIZE = 13;",
      'text("ANEXA 1 - INVENTAR IMOBIL", { size: 14, font: bold, color: NAVY, gap: 8 })',
      "const numbering = `Pagina ${i + 1} din ${pages.length}`",
    ]) expect(source).toContain(fragment);
  });
});

describe("BI3: traducerea salvată pe contract", () => {
  const error = (run: () => unknown) => {
    try { run(); } catch (caught) { return caught; }
    return null;
  };

  it("contract marcat bilingv fără traducere sau cu una invalidă: eroare clară, nu PDF doar în română", async () => {
    const item = contractCase("commission");
    const translation = await translated(item, "en");
    const cases: [string, () => unknown][] = [
      ["missing", () => stored(item, undefined, "en")],
      ["missing", () => stored(item, null, "en")],
      ["invalid", () => stored(item, { language: "en" })],
      ["invalid", () => stored(item, "text")],
      ["language", () => stored(item, translation, "de")],
      ["language", () => stored(item, { ...translation, language: "ro" })],
      ["labels", () => stored(item, { ...translation, labels: { ...translation.labels, signatures: "" } })],
      // Fără clauza de prevalență, cu un paragraf în minus sau cu unul netradus.
      ["body", () => stored(item, { ...translation, body: { paragraphs: translation.body.paragraphs.slice(0, -2) } })],
      ["body", () => stored(item, { ...translation, body: { paragraphs: translation.body.paragraphs.filter((_row, index) => index !== 4) } })],
      ["body", () => stored(item, { ...translation, body: { paragraphs: translation.body.paragraphs.map((row, index) => (index === 4 ? { ...row, translated: " " } : row)) } })],
      // Textul contractului a fost schimbat după traducere.
      ["body", () => contractBilingual({ data: { translation }, body: `${item.body}\nUn rand adaugat ulterior.`, gdprBody: null, inventoryItems: null })],
      ["notice", () => stored(item, { ...translation, gdprNotice: null })],
    ];
    for (const [reason, run] of cases) {
      const caught = error(run);
      expect(caught).toBeInstanceOf(ContractBilingualError);
      expect((caught as ContractBilingualError).reason).toBe(reason);
      const message = (caught as Error).message;
      expect(message).toContain("Contractul este bilingv, dar traducerea lui lipsește sau nu mai corespunde");
      // Mesajul nu conține nimic din contract.
      for (const value of [ANA.fullName, ANA.cnp, ANA.idNumber, ANA.address, ANA.phone, ORG.legal_name, ADDRESS]) expect(message).not.toContain(value);
    }
  });

  it("inventar schimbat după traducere: traducerea nu mai este acceptată", async () => {
    const item = contractCase("rent_agreement");
    const translation = await translated(item, "en");
    expect(stored(item, translation)!.inventory!.items).toHaveLength(item.items!.length);
    const renamed = { ...item, items: item.items!.map((entry, index) => (index === 0 ? { ...entry, name: "Alt obiect fictiv" } : entry)) };
    expect((error(() => stored(renamed, translation)) as ContractBilingualError).reason).toBe("inventory");
    expect((error(() => stored({ ...item, items: item.items!.slice(1) }, translation)) as ContractBilingualError).reason).toBe("inventory");
  });

  it("numărul tipărit pus de baza de date ajunge în ambele coloane, cu „seria … nr. …” tradus", async () => {
    const item = contractCase("commission");
    const translation = await translated(item, "en");
    expect(translation.body.paragraphs[1]!.ro).toContain("{{contract.serie_numar}}");
    const row = stored(item, translation)!.body[1]!;
    expect(row.ro).toMatch(/^seria CM nr\. 150 din /);
    expect(row.translated).toMatch(/^seria CM nr\. 150 ~en din /);
    expect(row.translated).not.toContain("{{");
    const labels = { "number.series": "series [[V1]] no. [[V2]]", "number.plain": "no. [[V1]]", "title.commission": "Commission agreement", generatedAt: "generated on [[V1]]" };
    expect(translatedPrintedNumber("seria CM nr. 150", labels)).toBe("series CM no. 150");
    expect(translatedPrintedNumber("nr. 7", labels)).toBe("no. 7");
    expect(translatedSubtitle(labels, { kind: "commission", printedNumber: "seria CM nr. 150", signingDate: "15.01.2026" })).toBe("series CM no. 150 / 15.01.2026");
    expect(translatedSubtitle(labels, { kind: "commission", generatedOn: "28.12.2026" })).toBe("Commission agreement · generated on 28.12.2026");
  });

  it("funcția reprezentantului legal se traduce, fără să ajungă la AI ca valoare personală", async () => {
    const item = contractCase("exclusive_representation");
    expect([...item.book.texts.values()]).toContain("administrator");
    expect([...item.book.values.values()]).not.toContain("administrator");
    const translation = await translated(item, "en");
    const row = translation.body.paragraphs.find((pair) => pair.ro.includes("in calitate de administrator"))!;
    expect(row.translated).toContain("administrator ~en");
    expect(row.translated).toContain(ORG.legal_representative);
  });

  it("generarea PDF-ului citește traducerea din datele contractului", () => {
    // CR4: generarea PDF-ului s-a mutat în `pdf-store.server.ts`.
    const source = readFileSync(new URL("./pdf-store.server.ts", import.meta.url), "utf8");
    expect(source).toMatch(/contractBilingual\(\{\s*data: contract\.data, body: documentBody, gdprBody, inventoryItems: pdfInventory\?\.items \?\? null,\s*\}\)/);
    expect(source).toContain("translation: bilingual,");
  });
});
