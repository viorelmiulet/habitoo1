import { describe, expect, it } from "vitest";
import {
  mobileAppPromoInstalled,
  mobileAppPromoKey,
  mobileAppPromoLater,
  mobileAppPromoVisible,
} from "./mobile-app-promo";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 23, 8, 0, 0);

describe("cardul aplicației de Android pe Acasă – regula de afișare", () => {
  it("cheia este pe utilizator", () => {
    expect(mobileAppPromoKey("u1")).toBe("habitoo.mobileAppPromo.v1.u1");
  });

  it("fără valoare salvată, cardul apare", () => {
    expect(mobileAppPromoVisible(null, NOW)).toBe(true);
    expect(mobileAppPromoVisible(undefined, NOW)).toBe(true);
    expect(mobileAppPromoVisible("", NOW)).toBe(true);
  });

  it("după „Am instalat-o”, cardul nu mai apare", () => {
    const saved = mobileAppPromoInstalled();
    expect(mobileAppPromoVisible(saved, NOW)).toBe(false);
    expect(mobileAppPromoVisible(saved, NOW + 3650 * DAY)).toBe(false);
  });

  it("după „Nu acum”, cardul lipsește 30 de zile și revine după aceea", () => {
    const saved = mobileAppPromoLater(NOW);
    expect(mobileAppPromoVisible(saved, NOW)).toBe(false);
    expect(mobileAppPromoVisible(saved, NOW + 29 * DAY)).toBe(false);
    expect(mobileAppPromoVisible(saved, NOW + 30 * DAY - 1)).toBe(false);
    expect(mobileAppPromoVisible(saved, NOW + 30 * DAY)).toBe(true);
    expect(mobileAppPromoVisible(saved, NOW + 31 * DAY)).toBe(true);
  });

  it("cu o valoare salvată stricată, cardul apare", () => {
    for (const broken of ["{", "abc", "null", "42", "[]", '{"state":"later"}', '{"state":"later","until":"maine"}', '{"state":"altceva"}']) {
      expect(mobileAppPromoVisible(broken, NOW)).toBe(true);
    }
  });
});
