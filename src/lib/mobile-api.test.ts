import { describe, expect, it } from "vitest";

import { scoreMatch } from "./matching";
import { activityEnd, cleanList, consentProblem, floorLabel, ownLeadsFilter, rankMatches, requestTitle, searchTerm } from "./mobile-api";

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

describe("aplicația de telefon — matching și activități", () => {
  const request = (over: Record<string, unknown> = {}) => ({
    id: "r1", assigned_to: "agent-1", kind: "buy" as const, budget_min: null, budget_max: 100_000, cities: ["București"], areas: ["Titan"],
    rooms_min: 2, rooms_max: 3, surface_min: null, features: [], property_type: "apartment", ...over,
  });
  const property = (over: Record<string, unknown> = {}) => ({
    id: "p1", assigned_to: "agent-2", transaction_kind: "sale" as const, price: 95_000, city: "București", district: "Titan", address: null,
    rooms: 2, surface: 55, features: [], property_type: "apartment" as const, status: "active" as const, ...over,
  });

  it("ordonează perechile după scor, cu același scor ca pe pagina Matching, și lasă deoparte ce e sub prag", () => {
    const rows = rankMatches([request()], [property({ id: "bad", transaction_kind: "rent", price: 900_000, city: "Cluj", rooms: 6 }), property()]);
    expect(rows.map((row) => row.property.id)).toEqual(["p1"]);
    expect(rows[0]?.match.score).toBe(scoreMatch(request(), property()).score);
    expect(rows[0]?.label).toBe("Match excelent");
    expect(rankMatches([request()], [property()], { minScore: 101 })).toEqual([]);
  });

  it("„doar ale mele” păstrează perechile în care cererea sau proprietatea e a agentului", () => {
    expect(rankMatches([request()], [property()], { mineUserId: "agent-1" })).toHaveLength(1);
    expect(rankMatches([request()], [property()], { mineUserId: "agent-2" })).toHaveLength(1);
    expect(rankMatches([request()], [property()], { mineUserId: "agent-3" })).toHaveLength(0);
  });

  it("marchează perechile pentru care există deja un lead și respectă limita", () => {
    const rows = rankMatches([request()], [property(), property({ id: "p2" })], { savedPairs: new Set(["p2:r1"]) });
    expect(rows.find((row) => row.property.id === "p2")?.saved).toBe(true);
    expect(rows.find((row) => row.property.id === "p1")?.saved).toBe(false);
    expect(rankMatches([request()], [property(), property({ id: "p2" })], { limit: 1 })).toHaveLength(1);
  });

  it("sfârșitul activității este începutul plus durata", () => {
    expect(activityEnd("2026-12-21T10:00:00.000Z", 45)).toBe("2026-12-21T10:45:00.000Z");
    expect(activityEnd("2026-12-21T23:30:00+02:00", 0)).toBe("2026-12-21T21:30:00.000Z");
  });
});
