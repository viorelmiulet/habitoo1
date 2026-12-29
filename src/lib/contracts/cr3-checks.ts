// CR3: verificările comune ale așezării — semnăturile pe ultima pagină, cu text lângă ele, fără suprapuneri.
import { expect } from "vitest";
import { commaDiacritics } from "./printed";
import type { ContractPdfDetail, ContractPdfInput, ContractPdfLayout as BaseLayout, ContractPdfSlotParts as ContractPdfSlot, ContractPdfText } from "./pdf.server";

/** Așezarea și amănuntele ei, la un loc. */
export type ContractPdfLayout = Omit<BaseLayout, "slots"> & ContractPdfDetail;
export const fullLayout = (result: { layout: BaseLayout; detail: ContractPdfDetail }): ContractPdfLayout => ({ ...result.layout, ...result.detail });

const LEFT = 56;
/** Denumirea unui articol de inventar, pe rândul românesc (traducerea de sub ea este scrisă mai mic). */
export const isItem = (item: ContractPdfText) => /^Obiect fictiv \d+/.test(item.text) && item.size >= 7.6;
const isArticle = (line: string) => /^(Art\.|[IVXLC]+\.\s)/.test(line.trim());
const romanian = (input: ContractPdfInput) => input.translation?.body.map((row) => row.ro) ?? input.body.split("\n");
/** Rândurile de text din coloana din stânga, de pe o pagină, de deasupra unei înălțimi. */
const linesAbove = (layout: ContractPdfLayout, page: number, limit: number) =>
  new Set(layout.texts.filter((item) => item.page === page && (item.x === LEFT || item.x === layout.columns?.right) && item.y > limit && item.size !== 8).map((item) => item.y.toFixed(2))).size;
const onPage = (layout: ContractPdfLayout, page: number, limit: number, start: string) =>
  layout.texts.some((item) => item.page === page && item.y > limit && item.text.startsWith(start));

function expectSlots(layout: ContractPdfLayout, slots: ContractPdfSlot[], page: number, under: number) {
  expect(slots.length).toBeGreaterThan(0);
  for (const slot of slots) {
    expect(slot.page).toBe(page);
    expect(slot.top).toBeLessThan(under);
    expect(slot.bottom).toBeGreaterThanOrEqual(layout.floor);
    const { name, image, rule, proof } = slot.parts;
    // Numele, imaginea întreagă, linia și dovada semnării vin una sub alta, fără să se atingă.
    expect(name).toBeLessThan(slot.top - 9);
    if (image) {
      expect(image.top).toBeLessThanOrEqual(name - 2);
      expect(image.bottom).toBeGreaterThanOrEqual(rule + 1);
      expect(image.top - image.bottom).toBeGreaterThan(0);
    }
    expect(rule).toBeLessThan(name - 20);
    for (const [index, line] of proof.entries()) {
      expect(line + 5.5).toBeLessThanOrEqual(index ? proof[index - 1]! - 2 : rule);
    }
    // Sub ultimul rând al dovezii rămâne loc pentru titlul semnăturii de dedesubt.
    if (proof.length) expect(proof.at(-1)! - 2).toBeGreaterThanOrEqual(slot.bottom + 8 - 0.01);
  }
  for (const [index, a] of slots.entries()) {
    for (const b of slots.slice(index + 1)) {
      expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.bottom >= b.top - 0.001 || b.bottom >= a.top - 0.001).toBe(true);
    }
  }
}

/** Niciun text peste altul, nimic în subsol, nimic atins de linia aurie de sus. */
export function expectClean(layout: ContractPdfLayout) {
  const pages = new Map<number, ContractPdfText[]>();
  for (const item of layout.texts) {
    expect(item.y, item.text).toBeGreaterThanOrEqual(layout.floor);
    if (item.page > 0) expect(item.y + item.size * 0.75, item.text).toBeLessThanOrEqual(layout.rule - 2);
    pages.set(item.page, [...(pages.get(item.page) ?? []), item]);
  }
  for (const list of pages.values()) {
    list.sort((a, b) => b.y - a.y);
    for (const [index, a] of list.entries()) {
      for (let next = index + 1; next < list.length; next += 1) {
        const b = list[next]!;
        if (a.y - b.y >= 16) break;
        if (a.x + a.width <= b.x || b.x + b.width <= a.x) continue;
        expect(a.y - b.y, `„${a.text}” peste „${b.text}”`).toBeGreaterThanOrEqual(Math.min(a.size, b.size) * 0.95);
      }
    }
  }
  for (const row of layout.tables ?? []) expect(row.bottom).toBeGreaterThanOrEqual(layout.floor);
}

/** Semnăturile contractului: pe ultima lui pagină, imediat sub text, cu text de contract consistent lângă ele. */
export function expectContractLastPage(input: ContractPdfInput, layout: ContractPdfLayout) {
  const last = layout.notice ? layout.notice.firstPage - 1 : layout.pageCount - 1;
  const { signatures, tail } = layout;
  expect(signatures.page).toBe(last);
  expect(signatures.bottom).toBeGreaterThanOrEqual(layout.floor);
  expect(tail).not.toBeNull();
  expect(tail!.page).toBe(last);
  expect(signatures.top).toBeCloseTo(tail!.bottom, 5);
  expectSlots(layout, layout.slots, last, signatures.top);
  expect(layout.texts.filter((item) => item.text.startsWith("SEMNĂTURI"))).toHaveLength(1);

  if (input.inventory) {
    const count = input.inventory.items.length;
    const rows = layout.texts.filter((item) => item.page === last && item.y > signatures.top && isItem(item)).length;
    const whole = onPage(layout, last, signatures.top, "ANEXA 1");
    expect(rows >= Math.min(3, count) || whole, `${rows} rânduri de inventar pe pagina semnăturilor`).toBe(true);
    // CR7: cu totalul și încheierea, pagina semnăturilor are cel puțin 8 rânduri.
    expect(whole || layout.closing!.pages.at(-1)! >= 8, `${layout.closing!.pages.at(-1)} rânduri pe pagina semnăturilor`).toBe(true);
    expect(layout.closing!.rows).toBe(rows);
    expect(onPage(layout, last, signatures.top, "Total articole inventariate")).toBe(true);
    expect(onPage(layout, last, signatures.top, "Prezentul inventar")).toBe(true);
    // Capul de tabel se repetă pe fiecare pagină pe care continuă tabelul.
    const tablePages = new Set(layout.texts.filter(isItem).map((item) => item.page));
    for (const page of tablePages) expect(layout.texts.some((item) => item.page === page && item.text === "Denumire"), `cap de tabel pe pagina ${page + 1}`).toBe(true);
    expect(layout.closing).toMatchObject({ page: last });
    return;
  }
  const lines = linesAbove(layout, last, signatures.top);
  const heading = romanian(input).filter(isArticle).at(-1)?.trim() ?? null;
  const wholeArticle = heading !== null && onPage(layout, last, signatures.top, heading.slice(0, 18));
  // CR7: cel puțin 8 rânduri de contract lângă semnături, și când ultimul articol este întreg pe pagina lor.
  expect(lines >= 8 || last === 0, `${lines} rânduri de text pe pagina semnăturilor`).toBe(true);
  // Ce spune generatorul despre pagina semnăturilor se potrivește cu ce este desenat pe ea.
  expect(layout.closing).toMatchObject({ page: last, wholeArticle });
  expect(layout.closing!.lines).toBeLessThanOrEqual(lines);
}

/** Nota GDPR: pe pagina ei, cu semnăturile de primire pe pagina pe care se termină textul notei. */
export function expectNoticeLastPage(layout: ContractPdfLayout, lastPoint = "8. Furnizarea datelor") {
  const notice = layout.notice;
  expect(notice).not.toBeNull();
  const { firstPage, receipt, slots } = notice!;
  expect(firstPage).toBe(layout.signatures.page + 1);
  expect(receipt.page).toBe(layout.pageCount - 1);
  expectSlots(layout, slots, receipt.page, receipt.bottom);
  expect([...new Set(layout.texts.filter((item) => item.text.startsWith("Am primit un exemplar")).map((item) => item.page))]).toEqual([receipt.page]);
  const lines = linesAbove(layout, receipt.page, receipt.top);
  const wholePoint = onPage(layout, receipt.page, receipt.top, lastPoint);
  expect(wholePoint || lines >= 8 || receipt.page === firstPage).toBe(true);
  // CR7: cel puțin 8 rânduri de notă lângă semnăturile de primire.
  expect(lines >= 8 || receipt.page === firstPage, `${lines} rânduri de notă pe pagina semnăturilor`).toBe(true);
  // Titlul notei este primul text al paginii ei, sub linia aurie.
  const title = layout.texts.filter((item) => item.page === firstPage && item.text.startsWith("NOTĂ DE INFORMARE"));
  expect(title.length).toBeGreaterThan(0);
}

/** Ce nu are voie să se schimbe la semnare: paginile și locul fiecărei părți. */
export function placement(layout: ContractPdfLayout) {
  const slot = (one: ContractPdfSlot) => ({ page: one.page, x: one.x, top: one.top, bottom: one.bottom, name: one.parts.name, rule: one.parts.rule });
  return {
    pageCount: layout.pageCount, tail: layout.tail, signatures: layout.signatures, closing: layout.closing, slots: layout.slots.map(slot),
    notice: layout.notice ? { ...layout.notice, slots: layout.notice.slots.map(slot) } : null,
    // Textul contractului stă în același loc; se adaugă numai dovada semnării.
    texts: layout.texts.filter((item) => !/^(Semnat electronic|Semnătura|Signed|IP )/.test(item.text) && item.size !== 7).map((item) => `${item.page}|${item.x.toFixed(2)}|${item.y.toFixed(2)}|${item.text}`),
  };
}

/** Mărimea literelor din text rămâne cea obișnuită și rândurile nu se apropie. */
export function expectReadable(layout: ContractPdfLayout, marker: RegExp, size: number) {
  const lines = layout.texts.filter((item) => marker.test(item.text) && item.x === LEFT);
  for (const [index, line] of lines.entries()) {
    expect(line.size).toBe(size);
    const previous = lines[index - 1];
    if (previous && previous.page === line.page) expect(previous.y - line.y).toBeGreaterThanOrEqual(size * 1.5 - 0.01);
  }
}

/* ---------------- CR7: titluri, paragrafe despărțite și pagini aproape goale ---------------- */

/** Titlu de capitol, de articol sau punct numerotat al notei, așa cum apare în text. */
const isTitleText = (text: string, notice: boolean) => {
  const value = text.trim();
  if (!/\p{L}/u.test(value) || value.length > 90 || value.startsWith("•") || value.startsWith("|")) return false;
  return value === value.toUpperCase() || /^(art\.|articolul|cap\.|capitolul)\s/i.test(value) || /^[IVXLC]+\.\s/.test(value) || (notice && /^\d+\.\s+\p{Lu}/u.test(value));
};
type Placed = { text: string; pages: number[]; table: boolean; notice?: boolean };
const flat = (text: string) => text.split(/\s+/).filter(Boolean).join(" ");

/** Paragrafele unui text simplu, cu pagina fiecărui rând desenat. Rândurile de tabel rămân ca semn că urmează un tabel. */
function placedParagraphs(body: string, drawn: ContractPdfText[], notice = false): Placed[] {
  const out: Placed[] = [];
  let at = 0;
  for (const raw of commaDiacritics(body).split(/\r?\n/)) {
    const text = flat(raw);
    if (!text) continue;
    if (text.startsWith("|")) { out.push({ text, pages: [], table: true }); continue; }
    const pages: number[] = [];
    let joined = "";
    while (joined !== text) {
      const line = drawn[at];
      expect(line, `rândul desenat pentru „${text.slice(0, 40)}”`).toBeDefined();
      joined = joined ? `${joined} ${line!.text.trim()}` : line!.text.trim();
      expect(text.startsWith(joined), `„${joined.slice(-40)}” în „${text.slice(0, 40)}”`).toBe(true);
      pages.push(line!.page);
      at += 1;
    }
    out.push({ text, pages, table: false, notice });
  }
  return out;
}

/** Regulile CR7 pe un șir de paragrafe așezate: titlul nu rămâne singur, iar un paragraf se desparte cu două rânduri de fiecare parte. */
function expectParagraphRules(list: Placed[], tableUnder: (page: number) => boolean) {
  list.forEach((paragraph, index) => {
    if (paragraph.table) return;
    const { pages, text } = paragraph;
    const groups = new Map<number, number>();
    for (const page of pages) groups.set(page, (groups.get(page) ?? 0) + 1);
    const title = isTitleText(text, paragraph.notice === true) && pages.length <= 3;
    if (title) {
      expect(groups.size, `titlul „${text.slice(0, 40)}” despărțit între pagini`).toBe(1);
      const next = list[index + 1];
      if (!next) return;
      const page = pages[0]!;
      if (next.table) { expect(tableUnder(page), `tabelul de sub „${text.slice(0, 40)}”`).toBe(true); return; }
      const under = next.pages.filter((one) => one === page).length;
      expect(under, `rânduri sub titlul „${text.slice(0, 40)}” pe pagina ${page + 1}`).toBeGreaterThanOrEqual(Math.min(2, next.pages.length));
      return;
    }
    if (groups.size > 1) for (const [page, lines] of groups) expect(lines, `„${text.slice(0, 40)}” pe pagina ${page + 1}`).toBeGreaterThanOrEqual(2);
  });
}

/** O secțiune (contract, inventar, notă): nicio pagină aproape goală. */
function expectSectionPages(name: string, closing: ContractPdfDetail["closing"]) {
  if (!closing) return;
  const { pages, before } = closing;
  // În afara primei pagini a unui document scurt, fiecare pagină are cel puțin 8 rânduri.
  pages.forEach((lines, index) => { if (index > 0) expect(lines, `${name}: pagina ${closing.firstPage + index + 1}`).toBeGreaterThanOrEqual(8); });
  if (pages.length > 2) expect(pages[0]!, `${name}: prima pagină`).toBeGreaterThanOrEqual(8);
  if (!before) return;
  expect(before.lines).toBe(pages.at(-2));
  // Pagina de dinaintea semnăturilor: plină pe două treimi; mai scurtă numai când pe pagina lor a trecut doar cât trebuia.
  if (before.fill < 2 / 3 - 1e-6 && closing.moved) {
    expect(pages.at(-1)!, `${name}: ${pages.join(",")} cu pagina de dinainte plină ${Math.round(before.fill * 100)}%`).toBeLessThanOrEqual(8 + 6);
  }
}

/** CR7: titlurile, paragrafele despărțite și paginile aproape goale, pe tot documentul. */
export function expectPageRules(input: ContractPdfInput, layout: ContractPdfLayout) {
  const tablePages = new Set([...(layout.tables ?? []).map((row) => row.page), ...layout.texts.filter((item) => item.size === 9 && item.x === LEFT + 6).map((item) => item.page)]);
  const tableUnder = (page: number) => tablePages.has(page);
  if (layout.rows) {
    const list: Placed[] = layout.rows.map((row) => {
      const lines = new Map<string, number>();
      for (const line of [...row.left, ...row.right]) lines.set(`${line.page}|${line.y.toFixed(2)}`, line.page);
      return { text: row.ro.trim(), pages: [...lines.values()], table: false, notice: layout.notice ? row.page >= layout.notice.firstPage : false };
    });
    // Tabelul de vizionare stă între două rânduri de text: titlul de dinaintea lui se verifică față de tabel.
    const body = input.translation?.body ?? [];
    const withTables: Placed[] = [];
    let at = 0;
    for (const row of body) {
      if (!row.ro.trim()) continue;
      if (row.ro.trim().startsWith("|")) { withTables.push({ text: row.ro, pages: [], table: true }); continue; }
      const placed = list[at];
      if (placed && placed.text === row.ro.trim()) { withTables.push(placed); at += 1; }
    }
    expectParagraphRules([...withTables, ...list.slice(at)], tableUnder);
  } else {
    const noticeFirst = layout.notice?.firstPage ?? Number.POSITIVE_INFINITY;
    expectParagraphRules(placedParagraphs(input.body, layout.texts.filter((item) => item.x === LEFT && item.size === 10.5 && item.page < noticeFirst)), tableUnder);
    if (input.gdprNotice) {
      const text = input.gdprNotice.body.trim();
      const [, ...rest] = (text.endsWith("Am primit un exemplar al acestei note.") ? text.slice(0, -"Am primit un exemplar al acestei note.".length) : text).split(/\r?\n/);
      expectParagraphRules(placedParagraphs(rest.join("\n"), layout.texts.filter((item) => item.x === LEFT && item.size === 9.5 && item.page >= noticeFirst), true), tableUnder);
    }
  }
  expectSectionPages("contractul", layout.closing);
  expectSectionPages("textul de dinaintea inventarului", layout.body);
  expectSectionPages("nota", layout.notice?.closing ?? null);
}
