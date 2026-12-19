import { describe, expect, it } from "vitest";

import { cleanList, consentProblem, floorLabel, ownLeadsFilter, requestTitle, searchTerm } from "./mobile-api";

describe("aplicația de telefon — reguli de citire", () => {
  it("lead-urile și vizionările sunt implicit doar ale agentului sau neasignate (aceeași regulă ca în CRM)", () => {
    expect(ownLeadsFilter("11111111-1111-1111-1111-111111111111")).toBe(
      "assigned_to.eq.11111111-1111-1111-1111-111111111111,assigned_to.is.null",
    );
  });

  it("textul căutat nu poate schimba filtrul trimis bazei de date", () => {
    expect(searchTerm("  Militari,  status.eq.archived) ")).toBe("Militari status.eq.archived");
    expect(searchTerm("%%(*)")).toBe("");
    expect(searchTerm(undefined)).toBe("");
    expect(searchTerm("a".repeat(200))).toHaveLength(60);
  });

  it("etajul se citește ca în fișa proprietății", () => {
    expect(floorLabel(" Mansardă ", 4, 4)).toBe("Mansardă");
    expect(floorLabel(null, 4, 10)).toBe("4 din 10");
    expect(floorLabel(null, 0, 8)).toBe("Parter din 8");
    expect(floorLabel(null, 3, null)).toBe("3");
    expect(floorLabel(null, null, 10)).toBeNull();
  });
});

describe("aplicația de telefon — contacte și cereri", () => {
  it("acordul se poate bifa doar împreună cu modul în care a fost dat", () => {
    expect(consentProblem({ consent: true })).toBe("Alege modul în care clientul și-a dat acordul.");
    expect(consentProblem({ consent: true, consentMethod: "verbal" })).toBeNull();
    expect(consentProblem({ consent: false })).toBeNull();
    expect(consentProblem({})).toBeNull();
  });

  it("o cerere fără titlu primește unul din criteriile ei; titlul scris de agent rămâne", () => {
    expect(requestTitle({ kind: "buy", propertyType: "apartment", areas: ["Titan"], cities: ["București"] })).toBe("Cumpărare apartament, Titan");
    expect(requestTitle({ kind: "rent", propertyType: "studio", cities: ["Cluj-Napoca"] })).toBe("Închiriere garsonieră, Cluj-Napoca");
    expect(requestTitle({ kind: "invest" })).toBe("Investiție");
    expect(requestTitle({ title: "  Familia Pop  ", kind: "buy" })).toBe("Familia Pop");
  });

  it("zonele și localitățile se salvează fără goluri și fără dubluri", () => {
    expect(cleanList([" Titan ", "titan", "", "Dristor"])).toEqual(["Titan", "Dristor"]);
    expect(cleanList(undefined)).toEqual([]);
  });
});
