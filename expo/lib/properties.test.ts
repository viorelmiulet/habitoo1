import { describe, expect, test } from "bun:test";

import { cardPrice, floorText, newLeadsTagLabel, portalsLabel, propertyCardLabel, propertyFacts, propertyTags } from "./properties";

const base = { zone: "Parcul Teilor", area: 54, status: "active" as const };

describe("rândul cu zona, suprafața și etajul", () => {
  test("toate trei", () => {
    expect(propertyFacts({ ...base, floor: "4 din 8" })).toBe("Parcul Teilor · 54 m² · etajul 4 din 8");
  });
  test("doar unele", () => {
    expect(propertyFacts({ ...base, floor: null })).toBe("Parcul Teilor · 54 m²");
    expect(propertyFacts({ ...base, area: null, floor: "Parter" })).toBe("Parcul Teilor · Parter");
    expect(propertyFacts({ ...base, zone: "", floor: "2" })).toBe("54 m² · etajul 2");
    expect(propertyFacts(base)).toBe("Parcul Teilor · 54 m²");
    expect(propertyFacts({ ...base, area: 54.6 })).toBe("Parcul Teilor · 55 m²");
  });
  test("niciuna", () => {
    expect(propertyFacts({ zone: "", area: null, status: "active", floor: null })).toBe("");
    expect(propertyFacts({ zone: " ", area: null, status: "active" })).toBe("");
  });
  test("felul tranzacției stă la capăt; zona lipsește când titlul o numește deja", () => {
    expect(propertyFacts({ ...base, zone: "Drumul Taberei", title: "Apartament 2 camere, Drumul Taberei", floor: "3 din 8", deal: "sale" })).toBe("54 m² · etajul 3 din 8 · vânzare");
    expect(propertyFacts({ ...base, zone: "Titan", title: "Garsonieră renovată", area: 38, floor: "1 din 4", deal: "rent" })).toBe("Titan · 38 m² · etajul 1 din 4 · închiriere");
    expect(cardPrice("450 € / lună")).toBe("450 € pe lună");
    expect(cardPrice("89.000 €")).toBe("89.000 €");
  });
  test("etajul care începe cu o cifră primește „etajul”; un cuvânt rămâne cum vine", () => {
    expect(floorText("4 din 8")).toBe("etajul 4 din 8");
    expect(floorText("Parter")).toBe("Parter");
    expect(floorText("Mansardă")).toBe("Mansardă");
    expect(floorText(" ")).toBeNull();
    expect(floorText(undefined)).toBeNull();
  });
});

describe("etichetele", () => {
  test("portaluri: 1, 2, 19, 20, 101", () => {
    expect([1, 2, 19, 20, 101].map(portalsLabel)).toEqual(["pe un portal", "pe 2 portaluri", "pe 19 portaluri", "pe 20 de portaluri", "pe 101 portaluri"]);
  });
  test("lead-uri noi: 1, 2, 19, 20, 101", () => {
    expect([1, 2, 19, 20, 101].map(newLeadsTagLabel)).toEqual(["un lead nou", "2 lead-uri noi", "19 lead-uri noi", "20 de lead-uri noi", "101 lead-uri noi"]);
  });
  test("ordinea și nuanțele", () => {
    expect(propertyTags({ ...base, status: "draft", portalCount: 8, newLeads: 2 })).toEqual([
      { key: "portals", label: "pe 8 portaluri", tone: "green", icon: "globe" },
      { key: "leads", label: "2 lead-uri noi", tone: "copper", icon: "userplus" },
      { key: "status", label: "ciornă", tone: "neutral", icon: "note" },
    ]);
  });
  test("fără etichete la 0 sau când câmpurile lipsesc", () => {
    expect(propertyTags({ ...base, portalCount: 0, newLeads: 0 })).toEqual([]);
    expect(propertyTags(base)).toEqual([]);
  });
  test("starea anunțului", () => {
    expect(propertyTags({ ...base, status: "reserved" })).toEqual([{ key: "status", label: "rezervat", tone: "neutral", icon: "note" }]);
    expect(propertyTags({ ...base, status: "active" })).toEqual([]);
  });
  test("ciorna spune ce îi lipsește, când serverul o știe", () => {
    expect(propertyTags({ ...base, status: "draft", hasDescription: false })).toEqual([{ key: "status", label: "ciornă · lipsește descrierea", tone: "neutral", icon: "note" }]);
    expect(propertyTags({ ...base, status: "draft", hasDescription: true })).toEqual([{ key: "status", label: "ciornă", tone: "neutral", icon: "note" }]);
    expect(propertyTags({ ...base, status: "draft" })).toEqual([{ key: "status", label: "ciornă", tone: "neutral", icon: "note" }]);
    expect(propertyTags({ ...base, status: "reserved", hasDescription: false })).toEqual([{ key: "status", label: "rezervat", tone: "neutral", icon: "note" }]);
  });
  test("eticheta pentru cititorul de ecran", () => {
    expect(propertyCardLabel({ ...base, title: "Garsonieră", portalCount: 1, newLeads: 1 }, "450 € / lună")).toBe(
      "Garsonieră, Parcul Teilor, 450 € / lună, pe un portal, un lead nou",
    );
    expect(propertyCardLabel({ ...base, title: "Garsonieră" }, "450 € / lună")).toBe("Garsonieră, Parcul Teilor, 450 € / lună");
  });
});
