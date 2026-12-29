// CR3: contractul cu inventar — semnăturile stau pe pagina pe care se termină inventarul, cu ultimele rânduri ale
// tabelului, totalul și încheierea; capul de tabel se repetă pe pagina nouă. De la 1 la 60 de articole. Date inventate.
import { describe, expect, it } from "vitest";
import { expectClean, expectContractLastPage, expectPageRules, isItem, placement } from "./cr3-checks";
import { EXTRA_LINES, PAGES_BEFORE, SWEEP, both, built } from "./pdf-last-page.shared";

describe.each([false, true])("CR3: inventarul și semnăturile (bilingv: %s)", (bilingual) => {
  for (const persons of [1, 2] as const) {
    it(`${persons === 1 ? "o persoană" : "două persoane"} pe parte, de la 1 la 60 de articole: semnăturile pe pagina pe care se termină inventarul`, async () => {
      const seen = { plain: 0, squeezed: 0, moved: 0 };
      for (let items = 1; items <= 60; items += 1) {
        const { unsigned, signed } = await both({ kind: "rent_agreement", persons, bilingual, items });
        for (const { input, layout } of [unsigned, signed]) {
          expectContractLastPage(input, layout);
          expectClean(layout);
          // Fiecare articol apare o singură dată, în ordine.
          const names = layout.texts.filter(isItem).map((item) => Number(item.text.match(/\d+/)![0]));
          expect(names).toEqual(Array.from({ length: items }, (_, index) => index + 1));
          // CR7: nicio pagină aproape goală, nici în contract, nici în inventar.
          expectPageRules(input, layout);
        }
        expect(unsigned.layout.pageCount, `${items} articole`).toBeLessThanOrEqual(PAGES_BEFORE.inventory[`${persons}-${bilingual ? "bi" : "ro"}`]![items - 1]!);
        expect(placement(signed.layout), `${items} articole`).toEqual(placement(unsigned.layout));
        const closing = unsigned.layout.closing!;
        seen[closing.moved ? "moved" : closing.squeezed ? "squeezed" : "plain"] += 1;
      }
      expect(seen.plain).toBeGreaterThan(0);
      expect(seen.squeezed + seen.moved).toBeGreaterThan(0);
    }, SWEEP);

    it(`${persons === 1 ? "o persoană" : "două persoane"} pe parte, cu textul lungit rând cu rând: contractul de dinaintea inventarului nu lasă o pagină cu câteva rânduri`, async () => {
      const lengths = new Set<number>();
      for (let extra = 0; extra <= EXTRA_LINES; extra += 1) {
        const { unsigned, signed } = await both({ kind: "rent_agreement", persons, bilingual, extra, items: 12 });
        for (const { input, layout } of [unsigned, signed]) {
          expectContractLastPage(input, layout);
          expectClean(layout);
          expectPageRules(input, layout);
          // Inventarul începe pe pagina lui, imediat după contract.
          const body = layout.body!;
          expect(body.firstPage).toBe(0);
          const annex = layout.texts.find((item) => item.text.startsWith("ANEXA 1"))!;
          expect(annex.page).toBe(body.page + 1);
          // Rândurile numărate de generator sunt cele desenate pe ultima pagină a contractului.
          const drawn = new Set(layout.texts.filter((item) => item.page === body.page && (item.x === 56 || item.x === layout.columns?.right) && item.size === (bilingual ? 9.5 : 10.5)).map((item) => item.y.toFixed(2))).size;
          expect(drawn).toBe(body.pages.at(-1));
          if (body.page > 0) expect(drawn, `${extra} rânduri: ultima pagină a contractului`).toBeGreaterThanOrEqual(8);
          if (body.before && body.before.fill < 2 / 3) expect(body.before.lines).toBeGreaterThanOrEqual(8);
        }
        expect(placement(signed.layout), `${extra} rânduri`).toEqual(placement(unsigned.layout));
        lengths.add(unsigned.layout.body!.pages.length);
      }
      // Textul a trecut peste cel puțin o margine de pagină.
      expect(lengths.size).toBeGreaterThan(1);
    }, SWEEP);
  }

  it("rândurile trecute pe pagina semnăturilor au deasupra capul de tabel, iar totalul și încheierea sunt sub ele", async () => {
    let found = false;
    for (let items = 4; items <= 60 && !found; items += 1) {
      const { layout } = await built({ kind: "rent_agreement", persons: 2, bilingual, signed: false, items });
      if (!layout.closing!.moved) continue;
      found = true;
      const last = layout.pageCount - 1;
      const page = layout.texts.filter((item) => item.page === last && item.y > layout.signatures.top).sort((a, b) => b.y - a.y);
      const y = (start: string) => page.find((item) => item.text.startsWith(start))!.y;
      const rows = page.filter(isItem);
      expect(rows.length).toBeGreaterThanOrEqual(3);
      expect(y("Denumire")).toBeGreaterThan(rows[0]!.y);
      expect(y("Total articole inventariate")).toBeLessThan(rows.at(-1)!.y);
      expect(y("Prezentul inventar")).toBeLessThan(y("Total articole inventariate"));
      // Titlul anexei rămâne pe pagina pe care începe inventarul.
      expect(page.some((item) => item.text.startsWith("ANEXA 1"))).toBe(false);
    }
    expect(found).toBe(true);
  }, SWEEP);
});
