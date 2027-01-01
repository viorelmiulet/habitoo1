// AC2 — „Calculator rapid”: grila onorariilor, notar, intabulare, impozit, comision, rată, citirea numerelor,
// configurația din SuperAdmin și valorile de rezervă. Numai date inventate.
import { describe, expect, it } from "vitest";
import {
  DASH, DEFAULT_CALCULATOR_CONFIG, DEFAULT_CALCULATOR_PREFS, bandLines, barShare, calculatorPrefsKey, commissionAmount, eurToRon, formatEuro, formatField, formatLei,
  formatVerifiedOn, loanEstimate, notaryEstimate, notaryFee, parseAmount, parseCalculatorPrefs, parsePrice, rateChange, resolveCalculatorConfig, ronToEur, validateCalculatorConfig,
} from "./home-calculator";

const near = (value: number | null | undefined, expected: number, digits = 2) => expect(value).toBeCloseTo(expected, digits);

describe("AC2 — onorariul notarial, fără TVA", () => {
  it.each([
    // [preț în lei, onorariu]
    [1, 230], [10_454, 230], [10_455, 230.01], // minimum 230 până la 10.454,54 lei
    [20_000, 440], [20_001, 440.019],
    [35_000, 725], [35_001, 725.016],
    [65_000, 1205], [65_001, 1205.015],
    [100_000, 1730], [100_001, 1705.011],
    [200_000, 2805], [200_001, 2805.009],
    [600_000, 6405], [600_001, 6405.006],
    [1_000_000, 8805],
  ])("preț %d lei → %d lei", (price, fee) => near(notaryFee(price), fee, 3));

  it("fără preț, cu zero sau cu un preț negativ nu există onorariu", () => {
    for (const price of [null, 0, -5, Number.NaN, Number.POSITIVE_INFINITY]) expect(notaryFee(price)).toBeNull();
  });
});

describe("AC2 — fila Notar", () => {
  it("exemplul proprietarului: 454.699 lei, cumpărător persoană fizică, deținut peste 3 ani", () => {
    const out = notaryEstimate(454_699, "person", "over3")!;
    expect(Math.round(out.notary)).toBe(6213);
    expect(Math.round(out.registry)).toBe(682);
    expect(Math.round(out.buyerTotal)).toBe(6895);
    expect(Math.round(out.sellerTax!)).toBe(4547);
    near(out.notary, 5097.291 * 1.21 + 45, 2);
    expect(out.buyerTotal).toBe(out.notary + out.registry);
  });

  it("deținut cel mult 3 ani: impozit 3%; vânzător firmă: fără sumă, nu se reține la notar", () => {
    near(notaryEstimate(100_000, "person", "upTo3")!.sellerTax, 3000);
    near(notaryEstimate(100_000, "person", "over3")!.sellerTax, 1000);
    const company = notaryEstimate(100_000, "person", "company")!;
    expect(company.sellerTax).toBeNull();
    expect(formatLei(company.sellerTax)).toBe(DASH);
    // Ce plătește cumpărătorul nu depinde de vânzător.
    expect(company.buyerTotal).toBe(notaryEstimate(100_000, "person", "over3")!.buyerTotal);
  });

  it("cumpărător firmă: intabulare 0,5%; persoană fizică 0,15%; minimum 60 lei", () => {
    near(notaryEstimate(454_699, "company", "over3")!.registry, 2273.495);
    near(notaryEstimate(454_699, "person", "over3")!.registry, 682.0485);
    expect(notaryEstimate(10_000, "person", "over3")!.registry).toBe(60);
    expect(notaryEstimate(10_000, "company", "over3")!.registry).toBe(60);
    near(notaryEstimate(40_000, "person", "over3")!.registry, 60);
    near(notaryEstimate(40_001, "person", "over3")!.registry, 60.0015, 4);
    // Notarul: onorariu × 1,21 + 45 lei de arhivare, fără TVA la arhivare.
    near(notaryEstimate(20_000, "person", "over3")!.notary, 440 * 1.21 + 45);
  });

  it("preț gol sau greșit: nicio estimare, iar pe card apare „—”, niciodată NaN", () => {
    for (const text of ["", "  ", "abc", "-5", "0", "85,000,5", "1.2.3", "12..5", "€85000"]) {
      const out = notaryEstimate(parsePrice(text), "person", "over3");
      expect(out).toBeNull();
      expect(formatLei(out?.buyerTotal)).toBe(DASH);
      expect(formatEuro(out?.sellerTax)).toBe(DASH);
    }
    expect(formatLei(Number.NaN)).toBe(DASH);
    expect(formatEuro(Number.POSITIVE_INFINITY)).toBe(DASH);
  });
});

describe("AC2 — citirea sumelor și legătura euro–lei", () => {
  it("85000, 85.000 și 85.000,50 sunt citite corect", () => {
    expect(parseAmount("85000")).toBe(85_000);
    expect(parseAmount("85.000")).toBe(85_000);
    expect(parseAmount("85.000,50")).toBe(85_000.5);
    expect(parseAmount(" 85 000 ")).toBe(85_000);
    expect(parseAmount("1.250.000")).toBe(1_250_000);
    expect(parseAmount("85000,5")).toBe(85_000.5);
    expect(parseAmount("2,5")).toBe(2.5);
    expect(parseAmount("2.5")).toBe(2.5);
    expect(parseAmount("0")).toBe(0);
    expect(parsePrice("0")).toBeNull();
  });

  it("prețul în euro și cel în lei se leagă prin cursul BNR; fără curs rămâne necunoscut", () => {
    near(eurToRon(85_000, 4.9765), 423_002.5);
    near(ronToEur(423_002.5, 4.9765), 85_000);
    expect(formatField(eurToRon(85_000, 4.9765))).toBe("423.002,5");
    expect(eurToRon(85_000, null)).toBeNull();
    expect(ronToEur(null, 4.9765)).toBeNull();
    expect(formatField(null)).toBe("");
  });

  it("diferența față de cursul anterior: creșterea e roșie, scăderea verde", () => {
    expect(rateChange(4.9765, 4.9753)).toEqual({ text: "+0,0012", tone: "up" });
    expect(rateChange(4.9753, 4.9765)).toEqual({ text: "−0,0012", tone: "down" });
    expect(rateChange(4.9765, 4.9765)).toEqual({ text: "neschimbat", tone: "same" });
    expect(rateChange(4.9765, null)).toBeNull();
  });
});

describe("AC2 — filele Comision și Rată", () => {
  it("comisionul: procentul aplicat prețului; implicit 2%", () => {
    expect(DEFAULT_CALCULATOR_PREFS.commission).toBe("2");
    expect(commissionAmount(85_000, 2)).toBe(1700);
    expect(commissionAmount(85_000, 0)).toBe(0);
    expect(commissionAmount(null, 2)).toBeNull();
    expect(commissionAmount(85_000, parseAmount("x"))).toBeNull();
    expect(commissionAmount(85_000, 101)).toBeNull();
  });

  it("exemplul proprietarului: 85.000 €, avans 15%, dobândă 6%, 30 de ani → rată de circa 433 €", () => {
    const out = loanEstimate(85_000, 15, 6, 30)!;
    expect(out.loan).toBe(72_250);
    expect(Math.round(out.monthly)).toBe(433);
    near(out.totalInterest, out.monthly * 360 - 72_250, 6);
    expect(formatEuro(out.monthly)).toBe("433 €");
    expect([DEFAULT_CALCULATOR_PREFS.down, DEFAULT_CALCULATOR_PREFS.interest, DEFAULT_CALCULATOR_PREFS.years]).toEqual(["15", "6", "30"]);
  });

  it("dobândă 0: creditul împărțit la numărul de luni, fără dobândă totală", () => {
    const out = loanEstimate(120_000, 0, 0, 10)!;
    expect(out.monthly).toBe(1000);
    expect(out.totalInterest).toBe(0);
    expect(barShare(out.loan, out.totalInterest)).toBe(1);
  });

  it("câmpuri goale sau greșite: nicio rată", () => {
    expect(loanEstimate(null, 15, 6, 30)).toBeNull();
    expect(loanEstimate(85_000, null, 6, 30)).toBeNull();
    expect(loanEstimate(85_000, 15, null, 30)).toBeNull();
    expect(loanEstimate(85_000, 15, 6, null)).toBeNull();
    expect(loanEstimate(85_000, 15, 6, 0)).toBeNull();
    expect(loanEstimate(85_000, 100, 6, 30)).toBeNull();
    expect(loanEstimate(85_000, -1, 6, 30)).toBeNull();
    expect(loanEstimate(85_000, 15, 6, 61)).toBeNull();
    expect(barShare(0, 0)).toBe(0);
    expect(barShare(6213, 682)).toBeCloseTo(0.9011, 3);
  });
});

describe("AC2 — configurația din SuperAdmin", () => {
  const good = () => structuredClone(DEFAULT_CALCULATOR_CONFIG);

  it("valorile de pornire sunt cele din ordin, verificate la 1 ianuarie 2027", () => {
    expect(validateCalculatorConfig(good())).toEqual({ ok: true, config: DEFAULT_CALCULATOR_CONFIG });
    expect(DEFAULT_CALCULATOR_CONFIG.verifiedOn).toBe("2027-01-01");
    expect(formatVerifiedOn(DEFAULT_CALCULATOR_CONFIG.verifiedOn)).toBe("1 ianuarie 2027");
    expect(DEFAULT_CALCULATOR_CONFIG.sourceUrl).toBe("https://cnpb.ro/assets/2024/12/norme-onorarii-2024.pdf");
    expect(bandLines(DEFAULT_CALCULATOR_CONFIG)).toEqual([
      "până la 20.000 lei: 2,2%, minimum 230 lei",
      "20.001–35.000 lei: 440 lei + 1,9% din ce depășește 20.000 lei",
      "35.001–65.000 lei: 725 lei + 1,6% din ce depășește 35.000 lei",
      "65.001–100.000 lei: 1.205 lei + 1,5% din ce depășește 65.000 lei",
      "100.001–200.000 lei: 1.705 lei + 1,1% din ce depășește 100.000 lei",
      "200.001–600.000 lei: 2.805 lei + 0,9% din ce depășește 200.000 lei",
      "peste 600.000 lei: 6.405 lei + 0,6% din ce depășește 600.000 lei",
    ]);
  });

  it("o configurație schimbată corect este primită și schimbă rezultatul", () => {
    const changed = { ...good(), vatPercent: 19, archiveFee: 50, taxOver3Percent: 2, verifiedOn: "2027-06-15" };
    const check = validateCalculatorConfig(changed);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    const out = notaryEstimate(20_000, "person", "over3", check.config)!;
    near(out.notary, 440 * 1.19 + 50);
    near(out.sellerTax, 400);
  });

  it.each([
    ["fără praguri", (c: Record<string, unknown>) => { c["bands"] = []; }, "cel puțin un prag"],
    ["primul prag nu pornește de la 0", (c: Record<string, unknown>) => { (c["bands"] as { from: number }[])[0]!.from = 10; }, "Primul prag pornește de la 0 lei."],
    ["praguri care nu cresc", (c: Record<string, unknown>) => { (c["bands"] as { from: number }[])[2]!.from = 20_000; }, "Pragul 3: pornește de la o sumă mai mare"],
    ["procent zero", (c: Record<string, unknown>) => { (c["bands"] as { percent: number }[])[1]!.percent = 0; }, "Pragul 2: procentul"],
    ["procent peste 100", (c: Record<string, unknown>) => { (c["bands"] as { percent: number }[])[1]!.percent = 101; }, "Pragul 2: procentul"],
    ["sumă de bază negativă", (c: Record<string, unknown>) => { (c["bands"] as { base: number }[])[1]!.base = -1; }, "Pragul 2: suma de bază"],
    ["prag cu text în loc de număr", (c: Record<string, unknown>) => { (c["bands"] as { base: unknown }[])[1]!.base = "440"; }, "Pragul 2: completează"],
    ["TVA negativ", (c: Record<string, unknown>) => { c["vatPercent"] = -1; }, "TVA"],
    ["TVA lipsă", (c: Record<string, unknown>) => { delete c["vatPercent"]; }, "TVA"],
    ["arhivare negativă", (c: Record<string, unknown>) => { c["archiveFee"] = -45; }, "Arhivarea"],
    ["intabulare peste 100%", (c: Record<string, unknown>) => { c["registryPersonPercent"] = 150; }, "Intabulare, persoană fizică"],
    ["impozit NaN", (c: Record<string, unknown>) => { c["taxUpTo3Percent"] = Number.NaN; }, "Impozit, deținut cel mult 3 ani"],
    ["sursă goală", (c: Record<string, unknown>) => { c["sourceName"] = "  "; }, "Sursa"],
    ["adresă fără https", (c: Record<string, unknown>) => { c["sourceUrl"] = "http://exemplu.test/grila.pdf"; }, "Adresa sursei"],
    ["dată inexistentă", (c: Record<string, unknown>) => { c["verifiedOn"] = "2027-02-30"; }, "Data ultimei verificări"],
  ])("refuză: %s", (_name, breakIt, message) => {
    const config = good() as unknown as Record<string, unknown>;
    breakIt(config);
    const check = validateCalculatorConfig(config);
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.errors.join(" ")).toContain(message);
  });

  it("valori de rezervă: citire eșuată, rând lipsă sau rând stricat → tarifele din ordin", () => {
    for (const stored of [undefined, null, "x", [], {}, { ...good(), bands: "nu" }, { ...good(), vatPercent: "21" }]) {
      expect(resolveCalculatorConfig(stored)).toEqual({ config: DEFAULT_CALCULATOR_CONFIG, fallback: true });
    }
    expect(resolveCalculatorConfig({ ...good(), vatPercent: 19 })).toMatchObject({ fallback: false, config: { vatPercent: 19 } });
  });
});

describe("AC2 — alegerile ținute minte", () => {
  it("cheia este separată pe utilizator, iar prețul nu se păstrează niciodată", () => {
    expect(calculatorPrefsKey("u1")).not.toBe(calculatorPrefsKey("u2"));
    const saved = JSON.stringify({ tab: "loan", buyer: "company", seller: "upTo3", commission: "2,5", down: "20", interest: "5,4", years: "25", eur: "85000", ron: "423000" });
    const prefs = parseCalculatorPrefs(saved);
    expect(prefs).toEqual({ tab: "loan", buyer: "company", seller: "upTo3", commission: "2,5", down: "20", interest: "5,4", years: "25" });
    expect(Object.keys(prefs).sort()).toEqual(Object.keys(DEFAULT_CALCULATOR_PREFS).sort());
  });

  it("ceva stricat sau necunoscut revine la valorile implicite", () => {
    expect(parseCalculatorPrefs(null)).toEqual(DEFAULT_CALCULATOR_PREFS);
    expect(parseCalculatorPrefs("{stricat")).toEqual(DEFAULT_CALCULATOR_PREFS);
    expect(parseCalculatorPrefs(JSON.stringify({ tab: "altceva", buyer: 5, commission: 2, years: "x".repeat(40) }))).toEqual(DEFAULT_CALCULATOR_PREFS);
    expect(DEFAULT_CALCULATOR_PREFS.tab).toBe("notary");
  });
});
