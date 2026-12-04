import { describe, expect, it } from "vitest";
import { matchRequestProperty } from "./social-requests";

const req = { transaction_type: "cumparare", property_type: "Apartament", rooms: 2, budget_min: null, budget_max: 90000, currency: "EUR", county: "București", city: "București", zones: ["Militari"] };
const prop = { transaction_kind: "sale" as const, property_type: "apartment", rooms: 2, price: 95000, currency: "EUR", county: "București", city: "București", district: "Militari" };

describe("cereri Facebook", () => {
  it("bugetul acceptă ±10%", () => {
    expect(matchRequestProperty(req, { ...prop, price: 99000 })).not.toBeNull();
    expect(matchRequestProperty(req, { ...prop, price: 99001 })).toBeNull();
  });
  it("tranzacția, camerele și zona trebuie să se potrivească", () => {
    expect(matchRequestProperty(req, { ...prop, transaction_kind: "rent" })).toBeNull();
    expect(matchRequestProperty(req, { ...prop, rooms: 3 })).toBeNull();
    expect(matchRequestProperty(req, { ...prop, district: "Drumul Taberei" })).toBeNull();
    expect(matchRequestProperty(req, prop)?.score).toBe(100);
  });
  it("oricare dintre zonele multiple se potrivește", () => {
    expect(matchRequestProperty({ ...req, zones: ["Drumul Taberei", "Militari"] }, prop)).not.toBeNull();
  });
});
