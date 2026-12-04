import { describe, expect, it } from "vitest";
import {
  classifyListingTransaction,
  formatListingPlace,
  listingHeadlineSuffix,
  listingPriceSuffix,
  listingShowsPricePerM2,
  listingTransactionLabel,
} from "./owner-listing-display";

describe("classifyListingTransaction", () => {
  it.each([
    ["Închiriere", "rent"],
    ["închiriere", "rent"],
    ["Inchiriere", "rent"],
    ["ÎNCHIRIERE", "rent"],
    ["rent", "rent"],
    ["Închiriere pe zi", "rent_day"],
    ["inchiriere PE ZI", "rent_day"],
    ["Vânzare", "sale"],
    ["vanzare", "sale"],
    ["sale", "sale"],
  ] as const)("%s → %s", (value, kind) => {
    expect(classifyListingTransaction(value)).toBe(kind);
  });

  it("valoarea goală nu are tip", () => {
    expect(classifyListingTransaction(null)).toBeNull();
    expect(classifyListingTransaction("")).toBeNull();
    expect(classifyListingTransaction("   ")).toBeNull();
    expect(listingTransactionLabel(null)).toBeNull();
  });
});

describe("afișarea tranzacției", () => {
  it("închirierea: „de închiriat”, „/ lună”, fără preț pe mp", () => {
    expect(listingHeadlineSuffix("Închiriere")).toBe("de închiriat");
    expect(listingPriceSuffix("Închiriere")).toBe(" / lună");
    expect(listingShowsPricePerM2("Închiriere")).toBe(false);
    expect(listingTransactionLabel("Inchiriere")).toBe("Închiriere");
  });

  it("închirierea pe zi: „de închiriat”, „/ zi”, fără preț pe mp", () => {
    expect(listingHeadlineSuffix("Închiriere pe zi")).toBe("de închiriat");
    expect(listingPriceSuffix("Închiriere pe zi")).toBe(" / zi");
    expect(listingShowsPricePerM2("Închiriere pe zi")).toBe(false);
    expect(listingTransactionLabel("Închiriere pe zi")).toBe("Închiriere pe zi");
  });

  it("vânzarea și valoarea goală rămân neschimbate", () => {
    for (const value of ["Vânzare", "", null]) {
      expect(listingHeadlineSuffix(value)).toBe("de vânzare");
      expect(listingPriceSuffix(value)).toBe("");
      expect(listingShowsPricePerM2(value)).toBe(true);
    }
    expect(listingTransactionLabel("Vânzare")).toBe("Vânzare");
  });
});

describe("formatListingPlace", () => {
  it("București cu cartier: cartier, sector, localitate, fără județ repetat", () => {
    expect(
      formatListingPlace({ neighborhood: "Lujerului", zone: "Sector 6", city: "București", county: "București" }),
    ).toBe("Lujerului, Sector 6, București");
  });

  it("București fără cartier", () => {
    expect(formatListingPlace({ neighborhood: null, zone: "Sector 3", city: "București", county: "Bucuresti" })).toBe(
      "Sector 3, București",
    );
  });

  it("altă localitate cu cartier păstrează județul diferit", () => {
    expect(formatListingPlace({ neighborhood: "Mărăști", zone: null, city: "Cluj-Napoca", county: "Cluj" })).toBe(
      "Mărăști, Cluj-Napoca, Cluj",
    );
  });

  it("altă localitate fără cartier; județ identic cu localitatea apare o dată", () => {
    expect(formatListingPlace({ city: "Timișoara", county: "Timiș" })).toBe("Timișoara, Timiș");
    expect(formatListingPlace({ city: "Brașov", county: "Brașov" })).toBe("Brașov");
  });

  it("folosește câmpul vechi de locație când lipsește localitatea și dă text gol fără date", () => {
    expect(formatListingPlace({ location: "Otopeni", county: "Ilfov" })).toBe("Otopeni, Ilfov");
    expect(formatListingPlace({})).toBe("");
  });
});
