import { describe, expect, it } from "bun:test";

import { budgetLabel, parseAmount, requestLine, roomsRange, splitList } from "./clients";

describe("cereri — buget și criterii", () => {
  it("suma scrisă cu puncte, spații sau monedă se salvează ca număr", () => {
    expect(parseAmount("90.000")).toBe(90000);
    expect(parseAmount("90 000 €")).toBe(90000);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("fără")).toBeNull();
  });

  it("bugetul se citește ca interval, plafon sau prag", () => {
    expect(budgetLabel(50000, 90000, "EUR")).toBe("50.000 – 90.000 €");
    expect(budgetLabel(null, 90000, "EUR")).toBe("până la 90.000 €");
    expect(budgetLabel(500, null, "RON")).toBe("de la 500 lei");
    expect(budgetLabel(null, null, "EUR")).toBeNull();
  });

  it("camerele se citesc ca interval", () => {
    expect(roomsRange(2, 3)).toBe("2–3 camere");
    expect(roomsRange(2, null)).toBe("cel puțin 2 camere");
    expect(roomsRange(null, null)).toBeNull();
  });

  it("rândul unei cereri arată bugetul și primele zone", () => {
    expect(requestLine({ budgetMin: null, budgetMax: 90000, currency: "EUR", areas: ["Titan", "Dristor", "Vitan"], cities: ["București"] })).toBe("până la 90.000 €, Titan, Dristor");
  });

  it("zonele scrise cu virgulă devin o listă", () => {
    expect(splitList("Titan, Dristor;  Vitan\n")).toEqual(["Titan", "Dristor", "Vitan"]);
  });
});
