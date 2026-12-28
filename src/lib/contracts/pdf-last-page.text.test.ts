// CR3: semnăturile stau pe ultima pagină a contractului, cu text de contract lângă ele — toate modelele, simplu și
// bilingv, cu una și cu două persoane pe parte, nesemnat și semnat, cu textul lungit rând cu rând. Date inventate.
import { describe, expect, it } from "vitest";
import { expectClean, expectContractLastPage, expectReadable, fullLayout, placement } from "./cr3-checks";
import { KINDS, KIND_LABEL } from "./cr3-fixture";
import { EXTRA_LINES, SWEEP, both, built, pageCountOf } from "./pdf-last-page.shared";

const CLAUSE = /^Clauza de proba \d+/;

describe.each([false, true])("CR3: ultima pagină a contractului (bilingv: %s)", (bilingual) => {
  for (const kind of KINDS) {
    for (const persons of [1, 2] as const) {
      it(`${KIND_LABEL[kind]}, ${persons === 1 ? "o persoană" : "două persoane"} pe parte: semnăturile pe ultima pagină, cu text, la fiecare lungime`, async () => {
        const seen = { plain: 0, squeezed: 0, moved: 0 };
        const pages = new Set<number>();
        for (let extra = 0; extra <= EXTRA_LINES; extra += 1) {
          const { unsigned, signed } = await both({ kind, persons, bilingual, extra, items: null, noNotice: true });
          for (const { input, layout } of [unsigned, signed]) {
            expectContractLastPage(input, layout);
            expectClean(layout);
            expectReadable(layout, CLAUSE, bilingual ? 9.5 : 10.5);
          }
          // Semnarea nu mută nimic: aceleași pagini și aceleași locuri.
          expect(placement(signed.layout), `${extra} rânduri`).toEqual(placement(unsigned.layout));
          const closing = unsigned.layout.closing!;
          seen[closing.moved ? "moved" : closing.squeezed ? "squeezed" : "plain"] += 1;
          pages.add(unsigned.layout.pageCount);
        }
        // Textul a trecut prin toate pozițiile: semnăturile au încăput pe loc, au încăput strânse și au luat text cu ele.
        expect(seen.plain).toBeGreaterThan(0);
        expect(seen.squeezed).toBeGreaterThan(0);
        expect(seen.moved).toBeGreaterThan(0);
        expect(pages.size).toBeGreaterThan(1);
      }, SWEEP);
    }
  }
});

describe("CR3: ordinea în care se caută loc", () => {
  it("strânse, semnăturile rămân pe pagina textului, iar literele și rândurile textului rămân la fel", async () => {
    let found = false;
    for (let extra = 0; extra <= EXTRA_LINES && !found; extra += 1) {
      const { layout, bytes } = await built({ kind: "commission", persons: 1, bilingual: false, signed: true, extra, noNotice: true });
      if (!layout.closing!.squeezed || layout.closing!.moved) continue;
      found = true;
      const before = await built({ kind: "commission", persons: 1, bilingual: false, signed: true, extra: extra - 1, noNotice: true });
      // Fără strângere ar fi fost nevoie de încă o pagină; așa, numărul de pagini rămâne al textului.
      expect(layout.pageCount).toBe(before.layout.pageCount);
      expect(await pageCountOf(bytes)).toBe(layout.pageCount);
      const sizes = (list: typeof layout.texts) => [...new Set(list.filter((item) => item.x === 56 && item.y > layout.signatures.top + 200).map((item) => item.size))];
      expect(sizes(layout.texts)).toEqual(sizes(before.layout.texts));
      // Blocul de semnături este mai scund, dar întreg.
      const height = layout.signatures.top - layout.signatures.bottom;
      expect(height).toBeLessThan(207.5);
      expect(height).toBeGreaterThanOrEqual(8 + 19.5 + 14 + 126 - 0.01);
    }
    expect(found).toBe(true);
  }, SWEEP);

  it("când nici strânse nu încap, trece cu ele ultimul articol întreg, cu titlul lui", async () => {
    let found = false;
    for (let extra = 0; extra <= EXTRA_LINES && !found; extra += 1) {
      const { layout } = await built({ kind: "commission", persons: 1, bilingual: false, signed: false, extra, noNotice: true });
      if (!layout.closing!.moved) continue;
      found = true;
      const last = layout.pageCount - 1;
      const top = layout.texts.filter((item) => item.page === last && item.x === 56).sort((a, b) => b.y - a.y)[0]!;
      expect(top.text).toBe("Art. 7. Dispoziții finale");
      expect(layout.closing).toMatchObject({ wholeArticle: true, page: last });
      // Pe pagina dinainte rămâne restul contractului, nu o pagină goală.
      expect(layout.texts.filter((item) => item.page === last - 1 && CLAUSE.test(item.text)).length).toBeGreaterThan(10);
    }
    expect(found).toBe(true);
  }, SWEEP);

  it("un ultim articol prea lung ca să încapă cu semnăturile lasă pe pagina lor ultimele lui paragrafe, cel puțin 8 rânduri", async () => {
    const { buildContractPdfWithLayout } = await import("./pdf.server");
    const agency = { name: "Agentia Demo" };
    const parties = [
      { role: "agent", roleLabel: "Agent", fullName: "Ion Fictiv", details: [] },
      { role: "client", roleLabel: "Client", fullName: "Ana Exemplu", details: [] },
    ];
    for (let count = 40; count <= 90; count += 1) {
      const body = ["CONTRACT DE PROBA", "", "Art. 1. Singurul articol", ...Array.from({ length: count }, (_, index) => `1.${index + 1}. Paragraf inventat numarul ${index + 1}.`)].join("\n");
      const layout = fullLayout(await buildContractPdfWithLayout({ title: "", body, agency, parties }));
      const last = layout.pageCount - 1;
      expect(layout.signatures.page).toBe(last);
      const lines = new Set(layout.texts.filter((item) => item.page === last && item.x === 56 && item.y > layout.signatures.top).map((item) => item.y.toFixed(2))).size;
      expect(lines >= 8 || last === 0, `${count} paragrafe: ${lines} rânduri lângă semnături`).toBe(true);
      expectClean(layout);
    }
  }, SWEEP);

  it("un paragraf foarte lung se desparte pe rânduri, ca semnăturile să aibă cel puțin 8 rânduri de text lângă ele", async () => {
    const { buildContractPdfWithLayout } = await import("./pdf.server");
    const sentence = "Propozitie inventata, repetata numai ca paragraful sa fie foarte lung. ";
    const parties = [
      { role: "agent", roleLabel: "Agent", fullName: "Ion Fictiv", details: [] },
      { role: "client", roleLabel: "Client", fullName: "Ana Exemplu", details: [] },
    ];
    for (let repeats = 30; repeats <= 70; repeats += 2) {
      const body = ["CONTRACT DE PROBA", "", "Art. 1. Singurul articol", `1.1. ${sentence.repeat(repeats)}`].join("\n");
      const layout = fullLayout(await buildContractPdfWithLayout({ title: "", body, agency: { name: "Agentia Demo" }, parties }));
      const last = layout.pageCount - 1;
      expect(layout.signatures.page).toBe(last);
      const lines = new Set(layout.texts.filter((item) => item.page === last && item.x === 56 && item.y > layout.signatures.top).map((item) => item.y.toFixed(2))).size;
      expect(lines >= 8 || last === 0, `${repeats} propoziții: ${lines} rânduri lângă semnături`).toBe(true);
      expectClean(layout);
    }
  }, SWEEP);

  it("șablonul propriu al agenției, fără titluri de articol, urmează aceeași regulă", async () => {
    const { buildContractPdfWithLayout } = await import("./pdf.server");
    const parties = [
      { role: "seller", roleLabel: "Vânzător", fullName: "Ana Exemplu", details: [] }, { role: "seller", roleLabel: "Vânzător", fullName: "Mara Nascocita", details: [] },
      { role: "buyer", roleLabel: "Cumpărător", fullName: "Ion Fictiv", details: [] }, { role: "agent", roleLabel: "Agent", fullName: "Dan Imaginar", details: [] },
    ];
    for (let count = 1; count <= 60; count += 1) {
      const body = Array.from({ length: count }, (_, index) => `Paragraf inventat numarul ${index + 1} al sablonului propriu.`).join("\n\n");
      const input = { title: "Contract de intermediere", body, agency: { name: "Agentia Demo" }, parties };
      const layout = fullLayout(await buildContractPdfWithLayout(input));
      expectContractLastPage(input, layout);
      expectClean(layout);
      expect(layout.slots).toHaveLength(4);
    }
  }, SWEEP);
});

describe("CR3: numărul de pagini al modelelor standard", () => {
  // Măsurat pe aceleași contracte fictive, semnate, cu nota GDPR și cu inventar de 12 articole: [înainte de CR3, acum].
  const PAGES: Record<string, [number, number]> = {
    "rent_agreement-ro-1p": [4, 4], "rent_agreement-ro-2p": [5, 5], "rent_agreement-bi-1p": [5, 5], "rent_agreement-bi-2p": [6, 6],
    "viewing-ro-1p": [4, 3], "viewing-ro-2p": [4, 3], "viewing-bi-1p": [4, 4], "viewing-bi-2p": [5, 4],
    "commission-ro-1p": [4, 3], "commission-ro-2p": [4, 3], "commission-bi-1p": [5, 4], "commission-bi-2p": [5, 5],
    "loan_for_use-ro-1p": [2, 2], "loan_for_use-ro-2p": [2, 2], "loan_for_use-bi-1p": [2, 2], "loan_for_use-bi-2p": [3, 3],
    "exclusive_representation-ro-1p": [5, 4], "exclusive_representation-ro-2p": [5, 4], "exclusive_representation-bi-1p": [6, 6], "exclusive_representation-bi-2p": [6, 6],
  };
  it("niciun model nu are mai multe pagini decât înainte, iar semnarea nu schimbă numărul lor", async () => {
    for (const kind of KINDS) for (const bilingual of [false, true]) for (const persons of [1, 2] as const) {
      const name = `${kind}-${bilingual ? "bi" : "ro"}-${persons}p`;
      const signed = await built({ kind, persons, bilingual, signed: true }, name);
      const unsigned = await built({ kind, persons, bilingual, signed: false });
      const [before, now] = PAGES[name]!;
      expect(signed.layout.pageCount, name).toBe(now);
      expect(unsigned.layout.pageCount, name).toBe(now);
      expect(now).toBeLessThanOrEqual(before);
      expect(await pageCountOf(signed.bytes)).toBe(now);
      expectContractLastPage(signed.input, signed.layout);
      expectClean(signed.layout);
    }
  }, SWEEP);
});
