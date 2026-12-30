import { describe, it, expect } from "vitest";
import { agencyTransactionPhrase, buildAgencyDescription, agencyDescriptionVariant, type AgencyDescriptionStats } from "./agency-description";
import { agencyJsonLd } from "./agency-seo";
import { publicCacheControl as edgeCache } from "../host-policy";
import { publicCacheControl, PUBLIC_PAGE_CACHE } from "./public-http";

const agency = { name: "Casa Bună", slug: "casa-buna", city: "Brașov", description: null as string | null, phone: "0268000000", email: null, website: null, logoUrl: null };
const stats: AgencyDescriptionStats = {
  total: 9, sale: 6, rent: 3,
  types: [{ value: "house", count: 2 }, { value: "apartment", count: 6 }, { value: "studio", count: 1 }],
  places: [{ value: "Brașov — Tractorul", count: 6 }, { value: "Săcele", count: 3 }],
  prices: [{ transaction: "sale", currency: "EUR", min: 70000, max: 250000, count: 6 }, { transaction: "rent", currency: "RON", min: 2000, max: 3500, count: 3 }],
  developments: ["Ansamblu Verde"],
};

describe("descriere automată publică", () => {
  it("descrierea proprie înlocuiește complet textul automat, fără mutații", () => {
    const input = { ...agency, description: "  Descriere proprie.  " };
    const result = buildAgencyDescription(input, stats);
    expect(result.description).toBe("Descriere proprie.");
    expect(result.automaticDescription).toContain("Casa Bună");
    expect(input.description).toBe("  Descriere proprie.  ");
  });
  it("include numai cifre, tipuri și locuri din agregatul public, în ordinea frecvenței", () => {
    const result = buildAgencyDescription(agency, stats).description ?? "";
    expect(result).toContain("9 oferte"); expect(result).toContain("6 la vânzare și 3 la închiriere");
    expect(result).toContain("apartamente, case și garsoniere");
    expect(result).toContain("Brașov — Tractorul și Săcele");
    expect(result).toContain("70.000–250.000 EUR"); expect(result).toContain("2.000–3.500 RON");
    expect(result).toContain("Ansamblu Verde"); expect(result).toContain(agency.phone);
    expect(result.split("\n\n")).toHaveLength(3);
    expect(result).not.toContain("București"); expect(result).not.toContain("500.000");
  });
  it("nu folosește afirmații interzise, agenți sau proprietari din obiecte suplimentare", () => {
    const untrustedAgency = { ...agency, agent: "Ion Agent", owner: "Proprietar Secret" };
    const untrustedStats = { ...stats, experience: 20 };
    const result = buildAgencyDescription(untrustedAgency, untrustedStats);
    expect(result.description).not.toMatch(/experiență|premii|lider|cea mai bună|clienți|Ion Agent|Proprietar Secret/i);
  });
  it("agenții cu date asemănătoare primesc variante distincte și stabile", () => {
    const a = buildAgencyDescription({ ...agency, slug: "agentia-a" }, stats).description;
    const b = buildAgencyDescription({ ...agency, slug: "agentia-b" }, stats).description;
    expect(a).not.toBe(b); expect(a).toBe(buildAgencyDescription({ ...agency, slug: "agentia-a" }, stats).description);
    expect(new Set(["a", "b", "c", "d"].map(slug => agencyDescriptionVariant(slug))).size).toBe(4);
  });
  it("fără oferte nu afișează descriere, inclusiv dacă există una proprie", () => {
    expect(buildAgencyDescription({ ...agency, description: "Proprie" }, { ...stats, total: 0 })).toEqual({ description: null, automaticDescription: null, metaDescription: null });
  });
  it("meta description are 140–160 caractere, inclusiv pentru nume foarte scurte sau lungi", () => {
    for (const name of ["A", "Casa Bună", "Agenție " + "Nume lung ".repeat(25)]) {
      for (const slug of ["a", "b", "c", "d"]) {
        const meta = buildAgencyDescription({ ...agency, name, slug, city: null }, stats).metaDescription ?? "";
        expect(meta.length).toBeGreaterThanOrEqual(140); expect(meta.length).toBeLessThanOrEqual(160);
      }
    }
  });
  it("intervalele apar de la trei oferte, separate pe tranzacție și monedă", () => {
    expect(buildAgencyDescription(agency, { ...stats, total: 2 }).description).not.toContain("70.000");
    const description = buildAgencyDescription(agency, { ...stats, total: 3, prices: stats.prices.map(p => ({ ...p, count: 2 })) }).description;
    expect(description).toContain("70.000–250.000 EUR");
    expect(description).toContain("2.000–3.500 RON");
  });
  it("JSON-LD folosește integral același text vizibil", () => {
    const result = buildAgencyDescription(agency, stats);
    expect(agencyJsonLd({ ...agency, description: result.description }, [])[0]?.["description"]).toBe(result.description);
  });
  it("citirea următoare reflectă imediat schimbarea ofertelor, nu o descriere salvată", () => {
    expect(buildAgencyDescription(agency, { ...stats, total: 10, sale: 7 }).description).toContain("7 la vânzare");
    expect(buildAgencyDescription(agency, stats).description).toContain("6 la vânzare");
    for (const policy of [edgeCache, publicCacheControl]) {
      const html = new Response("ok", { headers: { "content-type": "text/html" } });
      expect(policy(new Request("https://www.habitoo.ro/agentii/casa-buna"), html)).toBe("no-store");
      expect(policy(new Request("https://www.habitoo.ro/preturi"), html)).toBe(PUBLIC_PAGE_CACHE);
    }
  });
});

describe("SP6 — textul agenției este corect la orice număr", () => {
  // Numai date inventate. Adresa „agentia-fictiva” ia prima variantă a primei propoziții.
  const base = { name: "Agenția Fictivă", slug: "agentia-fictiva", city: "Brașov", description: null as string | null, phone: null, email: null, website: null };
  const make = (total: number, sale: number, rent: number, types: [string, number][], places: [string, number][] = []): AgencyDescriptionStats => ({
    total, sale, rent, types: types.map(([value, count]) => ({ value, count })), places: places.map(([value, count]) => ({ value, count })), prices: [], developments: [],
  });
  const text = (stats: AgencyDescriptionStats, agency = base) => buildAgencyDescription(agency, stats).description ?? "";
  const opening = (stats: AgencyDescriptionStats, agency = base) => text(stats, agency).split("\n\n")[0];

  it("0 oferte: niciun text", () => {
    expect(buildAgencyDescription(base, make(0, 0, 0, [])).description).toBeNull();
  });
  it("o ofertă, un tip, numai vânzare: exact propoziția cerută", () => {
    expect(agencyDescriptionVariant("agentia-fictiva")).toBe(0);
    expect(opening(make(1, 1, 0, [["studio", 1]]))).toBe("Agenția Fictivă din Brașov are acum o ofertă publicată în Habitoo, la vânzare: o garsonieră.");
    expect(opening(make(1, 0, 1, [["apartment", 1]]))).toBe("Agenția Fictivă din Brașov are acum o ofertă publicată în Habitoo, la închiriere: un apartament.");
  });
  it.each(["a", "b", "c", "d", "agentia-a", "benescarpe-fictiv"])("o ofertă, orice variantă (%s): fără zero, fără plural și fără enumerare", (slug) => {
    const result = text(make(1, 1, 0, [["studio", 1]], [["Brașov", 1]]), { ...base, slug });
    expect(result).not.toMatch(/\b0\b|publicate|oferte publicat|enumerate|frecven|garsoniere|și 0|1 la/);
    expect(result).toContain("o ofertă");
    expect(result).toContain("la vânzare: o garsonieră.");
  });
  it("două oferte: una la vânzare și una la închiriere, două tipuri enumerate", () => {
    const result = opening(make(2, 1, 1, [["studio", 1], ["house", 1]]));
    expect(result).toContain("2 oferte publicate în Habitoo: una la vânzare și una la închiriere.");
    expect(result).toMatch(/case și garsoniere/);
  });
  it("două oferte de același tip, numai închiriere: „toate”, fără enumerare", () => {
    expect(opening(make(2, 0, 2, [["studio", 2]]))).toBe("Agenția Fictivă din Brașov are acum 2 oferte publicate în Habitoo, toate la închiriere. Toate sunt garsoniere.");
  });
  it("20 de oferte: acordul cu „de”, ambele tranzacții și tipurile de la cele mai frecvente", () => {
    const result = opening(make(20, 12, 8, [["house", 3], ["apartment", 15], ["land", 2]]));
    expect(result).toContain("20 de oferte publicate în Habitoo: 12 la vânzare și 8 la închiriere.");
    expect(result).toContain("apartamente, case și terenuri");
    const sale = opening(make(20, 20, 0, [["apartment", 20]]));
    expect(sale).toBe("Agenția Fictivă din Brașov are acum 20 de oferte publicate în Habitoo, toate la vânzare. Toate sunt apartamente.");
  });
  it("cifra zero nu se scrie la nicio combinație", () => {
    for (const total of [1, 2, 20]) for (const [sale, rent] of [[total, 0], [0, total]] as const) for (const slug of ["a", "b", "c", "d"]) {
      const result = text(make(total, sale, rent, [["studio", total]]), { ...base, slug });
      expect(result).not.toMatch(/(^|[^\d.])0( |\.|,|$)/);
    }
    expect(agencyTransactionPhrase(5, 0, 0)).toBe("");
    expect(agencyTransactionPhrase(5, 3, 0)).toBe("3 la vânzare");
  });
  it("un tip necunoscut nu intră în text", () => {
    expect(opening(make(1, 1, 0, [["boat", 1]]))).toBe("Agenția Fictivă din Brașov are acum o ofertă publicată în Habitoo, la vânzare.");
  });
  it("localitatea se scrie ca în antet și nu se repetă ca singur loc al ofertelor", () => {
    const village = { ...base, city: "SAT DUDU COM. CHIAJNA" };
    const result = text(make(2, 2, 0, [["studio", 2]], [["Sat Dudu Com. Chiajna", 2]]), village);
    expect(result).toContain("din Dudu, com. Chiajna");
    expect(result).not.toMatch(/SAT DUDU|Sat Dudu/);
    expect(result.match(/Chiajna/g)).toHaveLength(1);
    expect(text(make(1, 1, 0, [["studio", 1]], [["Săcele", 1]]))).toContain("Oferta se află în Săcele.");
    expect(text(make(3, 3, 0, [["studio", 3]], [["Săcele", 3]]))).toContain("Toate ofertele se află în Săcele.");
  });
  it("descrierea pentru căutare rămâne cea dinainte", () => {
    expect(buildAgencyDescription(base, make(1, 1, 0, [["studio", 1]])).metaDescription).toMatch(/^Agenția Fictivă din Brașov are acum o ofertă publicate în Habitoo: 1 la vânzare și 0 la închiriere/);
  });
});
