import { describe, expect, it } from "vitest";
import { imobiliareLast, portalCardStatus, portalCardSummary } from "./portal-grid";
import { promotionsRemainingTotal } from "./promotions/limits";

describe("starea de pe cardul portalului", () => {
  it("Activ doar când portalul e activat și conectat", () => {
    expect(portalCardStatus({ activated: true, connectionStatus: "connected" }).label).toBe("Activ");
    expect(portalCardStatus({ activated: true }).label).toBe("Activ");
    expect(portalCardStatus({ activated: false, connectionStatus: "connected" }).label).toBe("Neactivat");
    expect(portalCardStatus({ activated: true, connectionStatus: "disconnected" }).label).toBe("Neactivat");
  });
  it("Eroare are prioritate, Solicitat apare doar fără portal activ", () => {
    expect(portalCardStatus({ activated: true, connectionStatus: "error", requested: true })).toMatchObject({ label: "Eroare", tone: "danger" });
    expect(portalCardStatus({ activated: false, connectionStatus: "disconnected", requested: true })).toMatchObject({ label: "Solicitat", tone: "warning" });
    expect(portalCardStatus({ activated: true, connectionStatus: "connected", requested: true }).label).toBe("Activ");
    expect(portalCardStatus({ activated: false, connectionStatus: "disconnected" })).toMatchObject({ label: "Neactivat", tone: "neutral" });
  });
});

describe("ordinea și rezumatul cardurilor", () => {
  it("Imobiliare.ro ajunge ultimul, restul își păstrează ordinea", () => {
    const ids = ["storia", "imobiliare_ro", "homezz", "vrexa"];
    expect(imobiliareLast(ids, (id) => id)).toEqual(["storia", "homezz", "vrexa", "imobiliare_ro"]);
    expect(imobiliareLast(["a", "b"], (id) => id)).toEqual(["a", "b"]);
  });
  it("sloturile și promovările apar doar unde există", () => {
    expect(portalCardSummary({ slots: { used: 3, total: 10 }, promotionsRemaining: 5 })).toEqual(["Sloturi: 3 / 10", "Promovări rămase: 5"]);
    expect(portalCardSummary({ slots: { used: 2, total: null } })).toEqual(["Sloturi: 2 folosite"]);
    expect(portalCardSummary({ slots: { used: 0, total: null }, promotionsRemaining: null })).toEqual([]);
    expect(portalCardSummary({ slots: null, promotionsRemaining: 0 })).toEqual(["Promovări rămase: 0"]);
  });
  it("promovările rămase se adună doar pe tipurile cu total setat", () => {
    expect(promotionsRemainingTotal([{ total: 4, used: 1 }, { total: null, used: 9 }, { total: 2, used: 5 }])).toBe(3);
    expect(promotionsRemainingTotal([{ total: null, used: 1 }])).toBeNull();
    expect(promotionsRemainingTotal([])).toBeNull();
  });
});
