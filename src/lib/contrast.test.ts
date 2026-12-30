import { describe, expect, it } from "vitest";
import { PUBLIC_PAGE_BACKGROUND, TEXT_CONTRAST_MIN, contrastRatio, offerPriceAccent, offerPriceStyle } from "./contrast";
import { safeAccent } from "./materials";

/** Culoarea textului paginilor publice în cele două teme (`--sp-t`). */
const TEXT = { light: "#0E1E2B", dark: "#E6EAEE" } as const;

describe("SP6 — contrastul prețului de pe ofertă", () => {
  it("calculează raportul WCAG", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBe(1);
    expect(contrastRatio("#777777", "#FFFFFF")).toBeCloseTo(4.48, 2);
    expect(contrastRatio("nu-e-culoare", "#FFFFFF")).toBe(1);
    expect(TEXT_CONTRAST_MIN).toBe(4.5);
  });

  // Cinci culori inventate, cum le-ar putea alege o agenție: aurie, galben deschis, bleumarin, roșu și gri mediu.
  it.each([
    ["#D6A85A", { light: false, dark: true }],
    ["#FFE680", { light: false, dark: true }],
    ["#0E1E2B", { light: true, dark: false }],
    ["#B3261E", { light: true, dark: false }],
    ["#7A8794", { light: false, dark: false }],
  ] as const)("%s: textul prețului are contrast cel puțin 4,5 în ambele teme", (accent, expected) => {
    expect(offerPriceAccent(accent)).toEqual(expected);
    const style = offerPriceStyle(accent);
    // Culoarea agenției rămâne mereu accentul.
    expect(style["--oprice-accent"]).toBe(accent);
    for (const theme of ["light", "dark"] as const) {
      const text = style[theme === "light" ? "--oprice-l" : "--oprice-d"] ?? TEXT[theme];
      expect(text === accent).toBe(expected[theme]);
      expect(contrastRatio(text, PUBLIC_PAGE_BACKGROUND[theme])).toBeGreaterThanOrEqual(TEXT_CONTRAST_MIN);
    }
  });

  it("culoarea textului trece pragul în ambele teme, iar o culoare greșită cade pe auriul Habitoo", () => {
    expect(contrastRatio(TEXT.light, PUBLIC_PAGE_BACKGROUND.light)).toBeGreaterThan(TEXT_CONTRAST_MIN);
    expect(contrastRatio(TEXT.dark, PUBLIC_PAGE_BACKGROUND.dark)).toBeGreaterThan(TEXT_CONTRAST_MIN);
    expect(offerPriceStyle(safeAccent("roșu"))["--oprice-accent"]).toBe(safeAccent(null));
  });
});
