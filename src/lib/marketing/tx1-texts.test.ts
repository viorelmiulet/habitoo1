// TX1 — împărțirea în propoziții, caseta „Pe scurt” și acordul cu numere în textele publice.
import { describe, expect, it } from "vitest";
import { splitSentences } from "./sentences";
import { answerForPath, heroParts, introBelowAnswer } from "./answer-content";
import { blogAnswer } from "./blog-aeo";
import { FEATURE_PAGES } from "./feature-pages";
import { DYNAMIC_INTEGRATION_PAGES, INTEGRATION_PAGES, publicLeadPortalListText, publicLeadPortalNames } from "@/lib/portals/integration-pages";
import { publicFaqGroups } from "./public-faq";
import { countPhrase, thousands } from "@/lib/ro-numbers";

describe("împărțirea în propoziții", () => {
  it("nu rupe numele de site la „.ro” și „.com”", () => {
    expect(splitSentences("Imobli.ro preia automat ofertele agenției din Habitoo. Administratorul activează integrarea.")).toEqual([
      "Imobli.ro preia automat ofertele agenției din Habitoo.",
      "Administratorul activează integrarea.",
    ]);
    expect(splitSentences("Habitoo trimite anunțurile pe Vumsi.com, prin contul de partener. Agenția nu introduce nimic.")).toEqual([
      "Habitoo trimite anunțurile pe Vumsi.com, prin contul de partener.",
      "Agenția nu introduce nimic.",
    ]);
    expect(splitSentences("Storia.ro și OLX.ro sunt printre cele mai vizitate locuri.")).toHaveLength(1);
  });
  it("nu rupe la „S.R.L.”, „nr. 35” și la numere zecimale", () => {
    expect(splitSentences("Firma Exemplu S.R.L. are sediul pe str. Fictivă nr. 35, etajul 2. Comisionul este 2.5% din preț.")).toEqual([
      "Firma Exemplu S.R.L. are sediul pe str. Fictivă nr. 35, etajul 2.",
      "Comisionul este 2.5% din preț.",
    ]);
    expect(splitSentences("Prețul este 73.000 €. Suprafața are 54,5 mp.")).toEqual(["Prețul este 73.000 €.", "Suprafața are 54,5 mp."]);
  });
  it("păstrează semnele de întrebare, exclamare și ghilimelele de închidere", () => {
    expect(splitSentences("Ai uitat parola? Apeși „Ai uitat parola?” și primești un link! Gata.")).toEqual([
      "Ai uitat parola?", "Apeși „Ai uitat parola?” și primești un link!", "Gata.",
    ]);
    expect(splitSentences("fără punct final")).toEqual(["fără punct final"]);
    expect(splitSentences("")).toEqual([]);
  });
  it("rezumatul unui articol de blog folosește aceeași împărțire", () => {
    expect(blogAnswer("Publici pe Imobli.ro și pe Locuit.ro dintr-un loc. A doua. A treia. A patra.", "")).toBe("Publici pe Imobli.ro și pe Locuit.ro dintr-un loc. A doua. A treia.");
  });
});

const PAGES = [
  ...INTEGRATION_PAGES.map((p) => ({ path: `/integrari/${p.slug}`, intro: p.intro })),
  ...DYNAMIC_INTEGRATION_PAGES.map((p) => ({ path: `/integrari/${p.slug}`, intro: p.intro })),
  ...FEATURE_PAGES.map((p) => ({ path: `/functionalitati/${p.slug}`, intro: p.intro })),
];

describe("caseta „Pe scurt” pe paginile de integrări și de funcționalități", () => {
  it.each(PAGES)("$path: începe cu începutul introducerii și are doar propoziții întregi", ({ path, intro }) => {
    const answer = answerForPath(path)!;
    expect(answer.length).toBeGreaterThan(40);
    // Nu începe din mijlocul unui nume („ro preia…”, „com, prin…”): primele cuvinte sunt cele ale introducerii.
    expect(intro[0]!.startsWith(answer.split(" ").slice(0, 3).join(" "))).toBe(true);
    expect(answer).not.toMatch(/^(ro|com)\b/);
    expect(answer).toMatch(/[.!?”]$/);
    const whole = intro.flatMap(splitSentences);
    for (const sentence of splitSentences(answer)) {
      expect(whole).toContain(sentence);
      expect(sentence).not.toMatch(/^(ro|com)[ ,]/);
    }
  });
  it.each(PAGES)("$path: nicio propoziție nu apare de două ori pe pagină", ({ path, intro }) => {
    // SP5: sub titlu stau primele propoziții ale introducerii, iar restul trece la „Pe larg”.
    const { lead, rest } = heroParts(path, undefined, intro);
    expect(introBelowAnswer(path, intro)).toEqual(rest);
    const shown = [...splitSentences(lead), ...rest.flatMap(splitSentences)];
    expect(shown).toEqual(intro.flatMap(splitSentences));
    for (const sentence of splitSentences(lead)) expect(rest.flatMap(splitSentences)).not.toContain(sentence);
  });
  it("un portal care nu e în registru își împarte introducerea la fel (SP5)", () => {
    expect(heroParts("/integrari/portal-fictiv", undefined, ["Prima. A doua. A treia."])).toEqual({ lead: "Prima. A doua.", rest: ["A treia."] });
    expect(introBelowAnswer("/integrari/portal-fictiv", ["Prima. A doua."])).toEqual([]);
  });
});

describe("acordul cu numere", () => {
  it("1 potrivire / 2 potriviri / 20 de potriviri", () => {
    expect(countPhrase(1, "potrivire", "potriviri")).toBe("1 potrivire");
    expect(countPhrase(2, "potrivire", "potriviri")).toBe("2 potriviri");
    expect(countPhrase(19, "potrivire", "potriviri")).toBe("19 potriviri");
    expect(countPhrase(20, "potrivire", "potriviri")).toBe("20 de potriviri");
    expect(countPhrase(100, "potrivire", "potriviri")).toBe("100 de potriviri");
    expect(countPhrase(101, "potrivire", "potriviri")).toBe("101 potriviri");
    expect(countPhrase(119, "potrivire", "potriviri")).toBe("119 potriviri");
    expect(countPhrase(120, "potrivire", "potriviri")).toBe("120 de potriviri");
    expect(countPhrase(0, "potrivire", "potriviri")).toBe("0 potriviri");
  });
  it("punct la mii", () => {
    expect(thousands(1200)).toBe("1.200");
    expect(thousands(999)).toBe("999");
    expect(countPhrase(39086, "anunț", "anunțuri")).toBe("39.086 de anunțuri");
    expect(countPhrase(13760, "ofertă", "oferte")).toBe("13.760 de oferte");
    expect(countPhrase(9709, "ofertă", "oferte")).toBe("9.709 oferte");
  });
});

describe("portalurile de pe care vin lead-uri", () => {
  it("o singură listă, din aceeași sursă ca pagina Integrări", () => {
    const names = publicLeadPortalNames();
    expect(names[0]).toBe("Storia.ro și OLX.ro");
    expect(names).toEqual(expect.arrayContaining(["HomeZZ.ro", "Housera.ro", "VDI.ro", "Properstar", "mvaimobiliare.ro"]));
    expect(new Set(names).size).toBe(names.length);
    const faq = publicFaqGroups().flatMap((g) => g.faqs).find((f) => f.q === "Primesc mesajele clienților de pe portaluri în CRM?")!;
    expect(faq.a).toContain(publicLeadPortalListText());
    const leads = FEATURE_PAGES.find((p) => p.slug === "lead-uri")!;
    expect(leads.benefits.map((b) => b.text).join(" ")).toContain(publicLeadPortalListText());
  });
});
