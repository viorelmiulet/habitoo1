// CR3: semnăturile stau pe ultima pagină a contractului, cu text de contract lângă ele — toate modelele, simplu și
// bilingv, cu una și cu două persoane pe parte, nesemnat și semnat, cu textul lungit rând cu rând. Date inventate.
import { describe, expect, it } from "vitest";
import { expectClean, expectContractLastPage, expectPageRules, expectReadable, fullLayout, placement } from "./cr3-checks";
import { KINDS, KIND_LABEL } from "./cr3-fixture";
import { EXTRA_LINES, PAGES_BEFORE, SWEEP, both, built, pageCountOf } from "./pdf-last-page.shared";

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
            // CR7: titlurile nu rămân singure, paragrafele se despart cu două rânduri de fiecare parte, nicio pagină aproape goală.
            expectPageRules(input, layout);
          }
          // CR7: niciun contract nu are mai multe pagini decât înainte.
          expect(unsigned.layout.pageCount, `${extra} rânduri`).toBeLessThanOrEqual(PAGES_BEFORE.text[`${kind}-${persons}-${bilingual ? "bi" : "ro"}`]![extra]!);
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
      if (!layout.closing!.squeezed || layout.closing!.squeezedAll || layout.closing!.moved) continue;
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

  it("când nici strânse nu încap, trec cu ele articole întregi, cu titlul lor, numai cât trebuie", async () => {
    let moved = 0;
    let whole = 0;
    for (let extra = 0; extra <= EXTRA_LINES; extra += 1) {
      const { layout } = await built({ kind: "commission", persons: 1, bilingual: false, signed: false, extra, noNotice: true });
      const closing = layout.closing!;
      if (!closing.moved) continue;
      moved += 1;
      const last = layout.pageCount - 1;
      const top = layout.texts.filter((item) => item.page === last && item.x === 56).sort((a, b) => b.y - a.y)[0]!;
      // Ultimul articol este întreg pe pagina semnăturilor; când el singur are mai puțin de 8 rânduri, vin cu el și ultimele rânduri de dinainte.
      if (closing.wholeArticle) { whole += 1; expect(layout.texts.some((item) => item.page === last && item.text === "Art. 7. Dispoziții finale")).toBe(true); }
      expect(top.text.length).toBeGreaterThan(0);
      expect(closing.page).toBe(last);
      // CR7: lângă semnături, cel puțin 8 rânduri; pe pagina dinainte rămâne restul contractului, nu o pagină aproape goală.
      expect(closing.pages.at(-1)).toBeGreaterThanOrEqual(8);
      expect(closing.before!.lines).toBeGreaterThanOrEqual(8);
      expect(closing.before!.fill, `${extra} rânduri`).toBeGreaterThanOrEqual(2 / 3 - 1e-6);
      expect(layout.texts.filter((item) => item.page === last - 1 && item.x === 56).length).toBeGreaterThan(10);
    }
    expect(moved).toBeGreaterThan(0);
    expect(whole).toBeGreaterThan(0);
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
      const input = { title: "", body, agency, parties };
      const layout = fullLayout(await buildContractPdfWithLayout(input));
      expectPageRules(input, layout);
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
      const input = { title: "", body, agency: { name: "Agentia Demo" }, parties };
      const layout = fullLayout(await buildContractPdfWithLayout(input));
      expectPageRules(input, layout);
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
      expectPageRules(input, layout);
      expect(layout.slots).toHaveLength(4);
    }
  }, SWEEP);
});

describe("CR7: titluri și paragrafe la marginea paginii", () => {
  const parties = [
    { role: "agent", roleLabel: "Agent", fullName: "Ion Fictiv", details: [] },
    { role: "client", roleLabel: "Client", fullName: "Ana Exemplu", details: [] },
  ];
  const sentence = "Propozitie inventata, pusa numai pentru verificarea asezarii in pagina. ";

  it("un titlu de capitol nu rămâne ultimul rând al paginii: trece pe pagina următoare cu cel puțin două rânduri din textul lui", async () => {
    const { buildContractPdfWithLayout } = await import("./pdf.server");
    let pushed = 0;
    for (const under of [1, 2, 3, 5]) {
      for (let filler = 20; filler <= 75; filler += 1) {
        const body = [
          "CONTRACT DE PROBA", "", "I. OBIECTUL CONTRACTULUI",
          ...Array.from({ length: filler }, (_, index) => `Rand inventat numarul ${index + 1}.`),
          "", "VII. PREDAREA IMOBILULUI", sentence.repeat(under * 2).trim(), "", "Art. 8. Dispozitii finale", sentence.repeat(3).trim(), sentence.repeat(2).trim(),
        ].join("\n");
        const input = { title: "", body, agency: { name: "Agentia Demo" }, parties };
        const layout = fullLayout(await buildContractPdfWithLayout(input));
        expectPageRules(input, layout);
        expectClean(layout);
        const lines = layout.texts.filter((item) => item.x === 56 && item.size === 10.5);
        for (const title of ["VII. PREDAREA IMOBILULUI", "Art. 8. Dispozitii finale"]) {
          const at = lines.findIndex((item) => item.text === title);
          const heading = lines[at]!;
          const below = lines.slice(at + 1).filter((item) => item.page === heading.page && item.y < heading.y && item.y > layout.signatures.top - (heading.page === layout.signatures.page ? 0 : 1e6));
          expect(below.length, `${title}, ${filler} rânduri înainte`).toBeGreaterThanOrEqual(2);
          // Titlul a trecut pe pagina următoare când sub el nu mai era loc: pagina dinainte se termină mai sus.
          if (at > 0 && lines[at - 1]!.page !== heading.page) pushed += 1;
        }
      }
    }
    expect(pushed).toBeGreaterThan(0);
  }, SWEEP);

  it("un articol lung se desparte între pagini cu cel puțin două rânduri de fiecare parte, fără să lase loc gol", async () => {
    const { buildContractPdfWithLayout } = await import("./pdf.server");
    let split = 0;
    for (let filler = 25; filler <= 45; filler += 1) {
      for (const long of [4, 7, 12]) {
        const body = [
          "CONTRACT DE PROBA", "", "Art. 1. Primul articol",
          ...Array.from({ length: filler }, (_, index) => `Rand inventat numarul ${index + 1}.`),
          "Art. 2. Articolul lung", sentence.repeat(long * 2).trim(), "Art. 3. Dispozitii finale", ...Array.from({ length: 12 }, (_, index) => `Incheiere inventata ${index + 1}.`),
        ].join("\n");
        const input = { title: "", body, agency: { name: "Agentia Demo" }, parties };
        const layout = fullLayout(await buildContractPdfWithLayout(input));
        expectPageRules(input, layout);
        expectClean(layout);
        const lines = layout.texts.filter((item) => item.x === 56 && item.size === 10.5);
        const start = lines.findIndex((item) => item.text === "Art. 2. Articolul lung") + 1;
        const end = lines.findIndex((item) => item.text === "Art. 3. Dispozitii finale");
        const pages = lines.slice(start, end).map((item) => item.page);
        if (new Set(pages).size > 1) {
          split += 1;
          for (const page of new Set(pages)) expect(pages.filter((one) => one === page).length).toBeGreaterThanOrEqual(2);
          // Prima parte umple pagina: sub ea nu ar mai fi încăput încă două rânduri.
          const firstPart = lines.slice(start, end).filter((item) => item.page === pages[0]);
          if (pages.filter((one) => one !== pages[0]).length > 2) expect(firstPart.at(-1)!.y - 2 * 15.75).toBeLessThan(layout.floor + 16);
        }
      }
    }
    expect(split).toBeGreaterThan(5);
  }, SWEEP);
});

describe("CR3: numărul de pagini al modelelor standard", () => {
  // Măsurat pe aceleași contracte fictive, semnate, cu nota GDPR și cu inventar de 12 articole: [înainte de CR3, acum].
  // CR7: închirierea simplă cu o persoană pe parte a coborât de la 4 la 3 pagini; restul au rămas la fel.
  const PAGES: Record<string, [number, number]> = {
    "rent_agreement-ro-1p": [4, 3], "rent_agreement-ro-2p": [5, 5], "rent_agreement-bi-1p": [5, 5], "rent_agreement-bi-2p": [6, 6],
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
