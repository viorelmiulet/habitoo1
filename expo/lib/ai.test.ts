import { describe, expect, it } from "bun:test";

import { applyProposal, creditsLine, creditsWord, handTexts, issueGroups, leadRequestProblem, scoreTone, takeTexts, toggled } from "./ai";

describe("AI pe textele anunțului", () => {
  it("numără creditele cu „de” la 20–99 și 00", () => {
    expect(creditsWord(1)).toBe("1 credit");
    expect(creditsWord(5)).toBe("5 credite");
    expect(creditsWord(20)).toBe("20 de credite");
    expect(creditsWord(300)).toBe("300 de credite");
    expect(creditsWord(1505)).toBe("1505 credite");
    expect(creditsWord(0)).toBe("0 credite");
  });

  it("spune câte credite s-au folosit și când se resetează", () => {
    expect(creditsLine({ used: 120, limit: 300, resetOn: "2027-01-01" })).toBe("120 din 300 de credite AI folosite. Se resetează pe 1 ianuarie.");
    expect(creditsLine({ used: 0, limit: 1500, resetOn: null })).toBe("0 din 1500 de credite AI folosite.");
  });

  it("înlocuiește tot sau adaugă la final, păstrând titlul scris de agent", () => {
    const current = { title: "Titlul meu", description: "Text vechi.\n" };
    const proposed = { title: "Titlu AI", description: "Text nou." };
    expect(applyProposal(current, proposed, "replace")).toEqual(proposed);
    expect(applyProposal(current, proposed, "append")).toEqual({ title: "Titlul meu", description: "Text vechi.\n\nText nou." });
    expect(applyProposal({ title: "", description: "" }, proposed, "append")).toEqual(proposed);
  });
});

describe("verificarea anunțului și analiza lead-ului", () => {
  it("grupează problemele ca pe site și păstrează un tip necunoscut", () => {
    const groups = issueGroups([
      { severity: "optional", message: "c", field: "x" },
      { severity: "required", message: "a", field: "x" },
      { severity: "__unknown__", message: "d", field: "x" },
    ]);
    expect(groups.map((g) => g.label)).toEqual(["Obligatoriu", "Opțional", "Altele"]);
    expect(issueGroups([])).toEqual([]);
  });

  it("nota e bună de la 80 și slabă sub 50", () => {
    expect([100, 80, 79, 50, 49].map(scoreTone)).toEqual(["good", "good", "fair", "fair", "poor"]);
  });

  it("o cerere nouă cere tipul, iar bugetul cere moneda", () => {
    expect(leadRequestProblem([], { hasRequest: true })).not.toBeNull();
    expect(leadRequestProblem(["rooms_min"], { hasRequest: false })).toContain("tip");
    expect(leadRequestProblem(["rooms_min"], { hasRequest: true })).toBeNull();
    expect(leadRequestProblem(["kind", "budget_max"], { hasRequest: false })).toContain("monedă");
    expect(leadRequestProblem(["kind", "budget_max", "currency"], { hasRequest: false })).toBeNull();
  });

  it("bifează și debifează fără dubluri", () => {
    expect(toggled(["kind"], "kind", true)).toEqual(["kind"]);
    expect(toggled(["kind"], "currency", true)).toEqual(["kind", "currency"]);
    expect(toggled(["kind", "currency"], "kind", false)).toEqual(["currency"]);
  });

  it("textul propus ajunge o singură dată, doar la anunțul lui", () => {
    handTexts("a", { title: "Titlu nou" });
    expect(takeTexts("b")).toBeNull();
    expect(takeTexts("a")).toEqual({ title: "Titlu nou" });
    expect(takeTexts("a")).toBeNull();
  });
});
