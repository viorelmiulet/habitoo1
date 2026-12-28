import { describe, expect, it } from "vitest";

import { SAFE_SHOW_SELECTORS, acceptsGuideInput } from "./onboarding-tour";
import { stage4Guides } from "./onboarding-stage4";

describe("ghidul „Bara de sus”: pașii căutării fără fereastră", () => {
  const steps = stage4Guides.find((guide) => guide.id === "topbar-tools")?.steps ?? [];
  const step = (id: string) => steps.find((s) => s.id === id);

  it("cei patru pași folosesc aceleași repere, în aceeași ordine", () => {
    expect(steps.slice(0, 4).map((s) => [s.id, s.selector, s.mode ?? "explain"])).toEqual([
      ["search", '[data-tour="global-search-open"]', "show"],
      ["input", '[data-tour="global-search-input"]', "do"],
      ["results", '[data-tour="global-search-results"]', "explain"],
      ["close", '[data-tour="global-search-close"]', "show"],
    ]);
    expect(SAFE_SHOW_SELECTORS[step("search")!.show as "topbar-search-open"]).toBe('[data-tour="global-search-open"]');
    expect(SAFE_SHOW_SELECTORS[step("close")!.show as "topbar-search-close"]).toBe('[data-tour="global-search-close"]');
  });

  it("pasul de scriere se încheie abia la două caractere, când apare lista", () => {
    const input = step("input");
    expect(input?.event).toBe("input");
    expect(input?.minChars).toBe(2);
    expect(acceptsGuideInput("p", input?.minChars)).toBe(false);
    expect(acceptsGuideInput(" p ", input?.minChars)).toBe(false);
    expect(acceptsGuideInput("po", input?.minChars)).toBe(true);
  });

  it("ceilalți pași de scriere rămân la un caracter", () => {
    expect(acceptsGuideInput("a")).toBe(true);
    expect(acceptsGuideInput("  ")).toBe(false);
  });

  it("niciun text nu mai vorbește despre o fereastră", () => {
    for (const s of steps.slice(0, 4)) expect(s.text).not.toMatch(/fereastr|dialog/i);
  });
});
