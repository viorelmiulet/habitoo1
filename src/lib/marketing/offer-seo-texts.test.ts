import { describe, expect, it } from "vitest";
import { OFFER_DESCRIPTION_MAX, OFFER_TITLE_MAX, offerBreadcrumbItems, offerJsonLd, offerSeoDescription, offerSeoTitle, type OfferSeoInput } from "./offer-seo";

const apartment: OfferSeoInput = {
  propertyType: "apartment", transactionKind: "sale", rooms: 2, usableSurface: 55, surface: 60, landSurface: null, floor: 3,
  district: "Militari", city: "Sector 6", price: 85000, currency: "EUR", agencyName: "Agenția Exemplu", reference: "HB-1361",
};
const studio: OfferSeoInput = { ...apartment, propertyType: "studio", rooms: 1, usableSurface: 38, floor: 0, reference: "HB-3006" };
const house: OfferSeoInput = { ...apartment, propertyType: "house", rooms: 4, usableSurface: 120, landSurface: 300, floor: 1, district: null, city: "Buftea", reference: "HB-2000" };
const land: OfferSeoInput = { ...apartment, propertyType: "land", rooms: 3, usableSurface: null, surface: null, landSurface: 500, floor: 2, district: null, city: "Chiajna", reference: "HB-1200" };
const all = [apartment, studio, house, land];

describe("SEA3 — titlul paginii de ofertă", () => {
  it("apartament, după modelul cerut", () => {
    expect(offerSeoTitle(apartment)).toBe("Apartament 2 camere de vânzare, Militari, Sector 6 – 55 mp | HB-1361");
  });
  it("garsoniera nu are niciodată număr de camere", () => {
    expect(offerSeoTitle(studio)).toBe("Garsonieră de vânzare, Militari, Sector 6 – 38 mp | HB-3006");
    expect(offerSeoTitle({ ...apartment, rooms: 1 })).toBe("Garsonieră de vânzare, Militari, Sector 6 – 55 mp | HB-1361");
    expect(offerSeoDescription(studio)).not.toMatch(/camer/);
  });
  it("casă și teren (fără camere, cu suprafața terenului)", () => {
    expect(offerSeoTitle(house)).toBe("Casă 4 camere de vânzare, Buftea – 120 mp | HB-2000");
    expect(offerSeoTitle(land)).toBe("Teren de vânzare, Chiajna – 500 mp | HB-1200");
  });
  it("închiriere", () => {
    expect(offerSeoTitle({ ...apartment, transactionKind: "rent" })).toBe("Apartament 2 camere de închiriat, Militari, Sector 6 – 55 mp | HB-1361");
  });
  it("ce lipsește se omite curat", () => {
    expect(offerSeoTitle({ ...apartment, district: null })).toBe("Apartament 2 camere de vânzare, Sector 6 – 55 mp | HB-1361");
    expect(offerSeoTitle({ ...apartment, district: " ", city: null, usableSurface: null, surface: null, rooms: null })).toBe("Apartament de vânzare | HB-1361");
    expect(offerSeoTitle({ ...apartment, reference: null })).toBe("Apartament 2 camere de vânzare, Militari, Sector 6 – 55 mp");
  });
  it("zona egală cu orașul apare o dată", () => {
    expect(offerSeoTitle({ ...apartment, district: "Bucureşti", city: "București" })).toBe("Apartament 2 camere de vânzare, București – 55 mp | HB-1361");
    expect(offerSeoTitle({ ...apartment, district: "Sector 6, Drumul Taberei" })).toBe("Apartament 2 camere de vânzare, Drumul Taberei, Sector 6 – 55 mp | HB-1361");
  });
  it("titlu lung: întâi fără suprafață, apoi fără zonă; referința rămâne", () => {
    const noSurface = offerSeoTitle({ ...apartment, district: "Militari Residence" });
    expect(noSurface).toBe("Apartament 2 camere de vânzare, Militari Residence, Sector 6 | HB-1361");
    const noZone = offerSeoTitle({ ...apartment, rooms: 3, transactionKind: "rent", district: "Bulevardul Iuliu Maniu, lângă metrou", city: "București Sectorul 6" });
    expect(noZone).toBe("Apartament 3 camere de închiriat, București Sectorul 6 | HB-1361");
    const extreme = offerSeoTitle({ ...apartment, district: "Zonă foarte lungă ".repeat(5), city: "Localitate foarte lungă ".repeat(4) });
    expect(extreme.endsWith(" | HB-1361")).toBe(true);
    for (const title of [noSurface, noZone, extreme]) expect(title).not.toMatch(/,\s*[|–]|–\s*\||,\s*,|\s{2}/);
  });
  it("limita de 65 de caractere înaintea referinței și titluri diferite la referințe diferite", () => {
    for (const offer of [...all, { ...apartment, district: "Militari Residence" }, { ...apartment, district: "Zonă foarte lungă ".repeat(5), city: "Localitate foarte lungă ".repeat(4) }]) {
      expect(offerSeoTitle(offer).replace(/ \| HB-\d+$/, "").length).toBeLessThanOrEqual(OFFER_TITLE_MAX);
      expect(offerSeoTitle(offer)).toMatch(/ \| HB-\d+$/);
    }
    expect(OFFER_TITLE_MAX).toBe(65);
    expect(offerSeoTitle(apartment)).not.toBe(offerSeoTitle({ ...apartment, reference: "HB-1362" }));
  });
});

describe("SEA3 — descrierea paginii de ofertă", () => {
  it("o propoziție din datele ofertei", () => {
    expect(offerSeoDescription(apartment)).toBe("Apartament 2 camere de vânzare în Militari, Sector 6: 55 mp utili, etaj 3, 85.000 €. Ofertă Agenția Exemplu, ref. HB-1361.");
    expect(offerSeoDescription(studio)).toBe("Garsonieră de vânzare în Militari, Sector 6: 38 mp utili, parter, 85.000 €. Ofertă Agenția Exemplu, ref. HB-3006.");
  });
  it("casă și teren: fără etaj; terenul fără camere", () => {
    expect(offerSeoDescription(house)).toBe("Casă 4 camere de vânzare în Buftea: 120 mp utili, 85.000 €. Ofertă Agenția Exemplu, ref. HB-2000.");
    expect(offerSeoDescription(land)).toBe("Teren de vânzare în Chiajna: 500 mp, 85.000 €. Ofertă Agenția Exemplu, ref. HB-1200.");
  });
  it("închiriere, fără preț, fără zonă, fără agenție", () => {
    expect(offerSeoDescription({ ...apartment, transactionKind: "rent", price: 450 })).toContain("de închiriat în Militari, Sector 6: 55 mp utili, etaj 3, 450 €/lună.");
    expect(offerSeoDescription({ ...apartment, price: 1250000, currency: "RON" })).toContain("etaj 3, 1.250.000 RON.");
    expect(offerSeoDescription({ ...apartment, floor: -1 })).toContain("55 mp utili, 85.000 €.");
    expect(offerSeoDescription({ ...apartment, price: null })).toContain("etaj 3, preț la cerere.");
    expect(offerSeoDescription({ ...apartment, district: null })).toContain("de vânzare în Sector 6: ");
    expect(offerSeoDescription({ ...apartment, district: null, city: null, agencyName: null })).toBe("Apartament 2 camere de vânzare: 55 mp utili, etaj 3, 85.000 €. Ref. HB-1361.");
    expect(offerSeoDescription({ ...apartment, district: "Sector 6", city: "sector 6" })).toContain("de vânzare în sector 6: ");
  });
  it("maximum 158 de caractere, fără rânduri noi, tăiată la cuvânt", () => {
    const long = { ...apartment, district: "Zonă\nfoarte lungă ".repeat(6), city: "Localitate foarte lungă ".repeat(8), agencyName: "Agenție cu nume\nfoarte lung ".repeat(4) };
    for (const offer of [...all, long]) {
      const text = offerSeoDescription(offer);
      expect(text.length).toBeLessThanOrEqual(OFFER_DESCRIPTION_MAX);
      expect(text).not.toMatch(/[\n\r\u00a0]|\s{2}/);
    }
    expect(OFFER_DESCRIPTION_MAX).toBe(158);
    const words = long.city.split(/\s+/).concat(["Apartament", "2", "camere", "de", "vânzare", "în"]);
    expect(words).toContain(offerSeoDescription(long).split(" ").pop());
  });
});

type Node = Record<string, unknown>;
type Ld = Parameters<typeof offerJsonLd>[0];
const ld: Ld & { agent: NonNullable<Ld["agent"]> } = { slug: "apartament-2-camere-militari-sector-6-hb-1361", title: "Apartament de test", description: "TVA INCLUS !!\n\nRând doi\r\n  cu spații.", price: 85000, currency: "EUR", transactionKind: "sale",
  city: "Sector 6", county: "București", district: "Militari", agencyName: "Agenția Exemplu", image: null, updatedAt: "2026-12-25T10:00:00.000Z", propertyType: "apartment", rooms: 2, usableSurface: 55, surface: 60,
  agent: { agencySlug: "agentia-exemplu", fullName: null, avatarUrl: null, phone: null } };
const node = (graph: Node[], type: string) => graph.find((n) => n["@type"] === type) as Node;
const about = (o: Partial<Ld>) => node(offerJsonLd({ ...ld, ...o }) as Node[], "RealEstateListing")["about"] as Node;
function emptyPaths(value: unknown, path = "$"): string[] {
  if (value === null || value === undefined || value === "") return [path];
  if (Array.isArray(value)) return value.length ? value.flatMap((v, i) => emptyPaths(v, `${path}[${i}]`)) : [path];
  if (typeof value === "object") return Object.entries(value as Node).flatMap(([k, v]) => emptyPaths(v, `${path}.${k}`));
  return [];
}

describe("SEA3 — JSON-LD al ofertei", () => {
  it("breadcrumb cu agenție: patru elemente, toate cu item", () => {
    const items = node(offerJsonLd(ld) as Node[], "BreadcrumbList")["itemListElement"] as Node[];
    expect(items.map((i) => [i["position"], i["name"], i["item"]])).toEqual([
      [1, "Acasă", "https://www.habitoo.ro/"], [2, "Agenții", "https://www.habitoo.ro/agentii"],
      [3, "Agenția Exemplu", "https://www.habitoo.ro/agentii/agentia-exemplu"], [4, "Apartament de test", `https://www.habitoo.ro/oferta/${ld.slug}`],
    ]);
    expect(items.map((i) => i["name"])).toEqual(offerBreadcrumbItems(ld).map((c) => c.name));
  });
  it("fără agenție publică: Acasă › oferta, tot cu item", () => {
    const items = node(offerJsonLd({ ...ld, agent: { ...ld.agent, agencySlug: null } }) as Node[], "BreadcrumbList")["itemListElement"] as Node[];
    expect(items.map((i) => i["name"])).toEqual(["Acasă", "Apartament de test"]);
    expect(items.every((i) => typeof i["item"] === "string" && String(i["item"]).startsWith("https://"))).toBe(true);
  });
  it("about are tipul potrivit și doar date valabile pentru el", () => {
    expect(about({})).toEqual({ "@type": "Apartment", numberOfRooms: 2, floorSize: { "@type": "QuantitativeValue", value: 55, unitCode: "MTK" }, address: { "@type": "PostalAddress", addressCountry: "RO", addressLocality: "Sector 6", addressRegion: "București" } });
    expect(about({ propertyType: "studio", rooms: 1 })["@type"]).toBe("Apartment");
    expect(about({ propertyType: "house" })["@type"]).toBe("House");
    expect(about({ propertyType: "altceva" })["@type"]).toBe("Accommodation");
    for (const propertyType of ["land", "office", "commercial"]) {
      expect(Object.keys(about({ propertyType })).sort()).toEqual(["@type", "address"]);
      expect(about({ propertyType })["@type"]).toBe("Place");
    }
    expect(Object.keys(about({ rooms: 0, usableSurface: null, surface: null })).sort()).toEqual(["@type", "address"]);
  });
  it("descrierea nu are rânduri noi; fără dată de publicare sau sursă", () => {
    const listing = node(offerJsonLd(ld) as Node[], "RealEstateListing");
    expect(listing["description"]).toBe("TVA INCLUS !! Rând doi cu spații.");
    expect(JSON.stringify(offerJsonLd(ld))).not.toMatch(/datePosted|datePublished|"source"|isBasedOn/);
  });
  it("nu există câmpuri goale sau null", () => {
    const bare = { ...ld, description: null, price: null, city: null, county: null, district: null, agencyName: null, rooms: null, usableSurface: null, surface: null, propertyType: null, agent: { ...ld.agent, agencySlug: null } };
    expect(emptyPaths(offerJsonLd(ld))).toEqual([]);
    expect(emptyPaths(offerJsonLd(bare))).toEqual([]);
  });
});
