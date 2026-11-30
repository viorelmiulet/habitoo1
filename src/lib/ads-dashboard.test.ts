import { describe, expect, it } from "vitest";
import { adsPeriod, adsRates, fillAdsDaily, microsToUnits, parseAdsRange, sumAdsTotals, todayInTimeZone } from "./ads-dashboard";

const row = (impressions: number, clicks: number, cost: number, conversions = 0) => ({ impressions, clicks, cost, conversions, conversionsValue: 0 });

describe("tabloul reclamelor — calcule", () => {
  it("transformă milionimile în moneda contului", () => {
    expect(microsToUnits("163250000")).toBe(163.25);
    expect(microsToUnits(undefined)).toBe(0);
  });

  it("adună zilele și calculează ratele din totaluri", () => {
    const totals = sumAdsTotals([row(100, 4, 40, 1), row(100, 6, 60, 1)]);
    expect(totals).toMatchObject({ impressions: 200, clicks: 10, cost: 100, conversions: 2 });
    expect(adsRates(totals)).toEqual({ ctr: 0.05, cpc: 10, conversionRate: 0.2, costPerConversion: 50 });
  });

  it("fără numitor, rata lipsește în loc să fie zero", () => {
    expect(adsRates(row(256, 10, 163.25, 0)).costPerConversion).toBeNull();
    expect(adsRates(row(0, 0, 0))).toEqual({ ctr: null, cpc: null, conversionRate: null, costPerConversion: null });
  });

  it("perioada cuprinde ultimele zile, cu ziua curentă inclusă", () => {
    const p = adsPeriod(7, "2026-11-30");
    expect(p.start).toBe("2026-11-24");
    expect(p.end).toBe("2026-11-30");
    expect(p.dates).toHaveLength(7);
    expect(adsPeriod(30, "2026-03-01").start).toBe("2026-01-31");
  });

  it("ziua curentă se ia în fusul contului", () => {
    expect(todayInTimeZone("Europe/Bucharest", new Date("2026-11-30T22:30:00Z"))).toBe("2026-12-01");
  });

  it("zilele lipsă din raport apar cu zero", () => {
    const filled = fillAdsDaily(["2026-11-29", "2026-11-30"], [{ date: "2026-11-30", ...row(85, 1, 6.09) }]);
    expect(filled).toEqual([{ date: "2026-11-29", ...row(0, 0, 0) }, { date: "2026-11-30", ...row(85, 1, 6.09) }]);
  });

  it("acceptă doar perioadele oferite", () => {
    expect(parseAdsRange("30")).toBe(30);
    expect(parseAdsRange("365")).toBe(7);
    expect(parseAdsRange(undefined)).toBe(7);
  });
});
