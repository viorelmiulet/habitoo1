import { describe, expect, it } from "vitest";

import { scoreMatch } from "./matching";
import { PropertyListItem, PropertySummary } from "./api-schemas/mobile";
import { activityEnd, cleanList, consentProblem, floorLabel, hasListingDescription, leadSearchFilter, ownLeadsFilter, rankMatches, requestTitle, searchTerm } from "./mobile-api";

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

  it("căutarea de lead-uri: nume, ce caută și telefon, fără deosebire de litere (ilike)", () => {
    expect(leadSearchFilter("  Popescu ")).toBe("name.ilike.%Popescu%,notes.ilike.%Popescu%,phone.ilike.%Popescu%");
    expect(leadSearchFilter("2 camere Titan")).toBe("name.ilike.%2 camere Titan%,notes.ilike.%2 camere Titan%,phone.ilike.%2 camere Titan%");
  });

  it("căutarea de lead-uri: sub 2 caractere nu filtrează", () => {
    expect(leadSearchFilter(undefined)).toBeNull();
    expect(leadSearchFilter("")).toBeNull();
    expect(leadSearchFilter(" a ")).toBeNull();
    expect(leadSearchFilter("%,_")).toBeNull();
    expect(leadSearchFilter("+")).toBeNull();
    expect(leadSearchFilter("ab")).not.toBeNull();
  });

  it("căutarea de lead-uri: virgula, parantezele, ghilimelele, %, _ și \\ nu schimbă filtrul", () => {
    const filter = leadSearchFilter(`Ana,assigned_to.is.null) or (stage.eq."won" 100%_\\x'`);
    expect(filter).toBe(
      ["name", "notes", "phone"].map((column) => `${column}.ilike.%Ana assigned to.is.null or stage.eq. won 100 x%`).join(","),
    );
    for (const text of ["a,b", "a(b", "a)b", 'a"b', "a%b", "a_b", "a\\b", "a'b", "a*b", "a:b"]) {
      const clauses = (leadSearchFilter(text) ?? "").split(",");
      expect(clauses).toEqual(["name.ilike.%a b%", "notes.ilike.%a b%", "phone.ilike.%a b%"]);
    }
  });

  it("căutarea de lead-uri: telefonul se caută după cifre, fără +40, 0040 sau 0 din față", () => {
    const whole = "phone.ilike.%7%1%2%3%4%5%6%7%8%";
    for (const typed of ["0712 345 678", "+40 712 345 678", "+40712345678", "0040712345678", "0712.345.678", "0712-345-678", "712345678", "40712345678"]) {
      expect(leadSearchFilter(typed)?.split(",").at(-1)).toBe(whole);
    }
    expect(leadSearchFilter("+40 712 345 678")).toBe(
      `name.ilike.%+40 712 345 678%,notes.ilike.%+40 712 345 678%,phone.ilike.%+40 712 345 678%,${whole}`,
    );
    // Un număr parțial se caută ca șir de cifre alăturate.
    expect(leadSearchFilter("0712 34")?.split(",").at(-1)).toBe("phone.ilike.%71234%");
    expect(leadSearchFilter("+40 71")?.split(",").at(-1)).toBe("phone.ilike.%71%");
    expect(leadSearchFilter("07")?.split(",").at(-1)).toBe("phone.ilike.%07%");
    // Un text cu litere nu primește filtrul de cifre.
    expect(leadSearchFilter("Titan 2")?.split(",")).toHaveLength(3);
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

describe("aplicația de telefon — anunțul are descriere (PD1a)", () => {
  it("are descriere doar când textul rămâne după tăierea spațiilor", () => {
    expect(hasListingDescription("Apartament luminos, aproape de parc.")).toBe(true);
    expect(hasListingDescription("  x \n")).toBe(true);
    expect(hasListingDescription("")).toBe(false);
    expect(hasListingDescription("   \n\t ")).toBe(false);
    expect(hasListingDescription(null)).toBe(false);
    expect(hasListingDescription(undefined)).toBe(false);
  });

  it("rezumatul din listă are hasDescription boolean și nu poartă textul descrierii", () => {
    const item = { id: "3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", title: "Apartament", zone: "Titan", address: "Strada Exemplu 1", deal: "sale", price: 100000, currency: "EUR", rooms: 2, area: 50, status: "draft", photoUrl: null, reference: null, floor: null, portalCount: 0, newLeads: 0 };
    expect(PropertyListItem.parse({ ...item, hasDescription: false, description: "text" })).toEqual({ ...item, hasDescription: false });
    expect(PropertyListItem.safeParse(item).success).toBe(false);
    expect(PropertyListItem.safeParse({ ...item, hasDescription: "da" }).success).toBe(false);
    expect(PropertyListItem.safeParse({ ...item, hasDescription: null }).success).toBe(false);
    expect("hasDescription" in PropertySummary.shape).toBe(true);
    expect("description" in PropertyListItem.shape).toBe(false);
  });
});
