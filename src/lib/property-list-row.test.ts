import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LEAD_STAGE_COLORS } from "./lead-pipeline";
import { PROPERTY_STATUSES } from "./property-list-filters";
import {
  canShowDeleteAction,
  formatPropertyListDetails,
  formatPropertyListPrice,
  portalDotTone,
  portalStateLabel,
  propertyCardFacts,
  propertyCardPrice,
  propertyCardTag,
} from "./property-list-row";

describe("property list row", () => {
  it("formats floor labels and singular rooms in the detail line", () => {
    expect(formatPropertyListDetails({ reference: "HB-1", rooms: 1, floor: -1 })).toBe("HB-1 · 1 cameră · demisol");
    expect(formatPropertyListDetails({ reference: "HB-2", floor: 0 })).toBe("HB-2 · parter");
  });

  it("formats rent prices, EUR and price per square metre", () => {
    expect(formatPropertyListPrice(114000, "EUR", "sale", 45)).toEqual({ main: "114.000 €", suffix: null, perSquareMeter: "2.533 €/m²" });
    expect(formatPropertyListPrice(450, "EUR", "rent", 50)).toEqual({ main: "450 €", suffix: "/lună", perSquareMeter: "9 €/m²" });
  });

  it("maps portal states to the requested dot tones", () => {
    expect(portalDotTone("published")).toBe("success");
    expect(portalDotTone("in_feed")).toBe("success");
    expect(portalDotTone("selected")).toBe("warning");
    expect(portalDotTone("syncing")).toBe("warning");
    expect(portalDotTone("expired")).toBe("warning");
    expect(portalDotTone("error")).toBe("danger");
    expect(portalDotTone("withdrawn")).toBe("neutral");
  });

  it("uses the same visible publication labels for equivalent portal states", () => {
    expect(portalStateLabel("published")).toBe("Publicat");
    expect(portalStateLabel("in_feed")).toBe("Publicat");
    expect(portalStateLabel("not_selected")).toBe("Nepublicat");
    expect(portalStateLabel("withdrawn")).toBe("Nepublicat");
  });

  it("shows Delete only when permission allows it", () => {
    expect(canShowDeleteAction(true)).toBe(true);
    expect(canShowDeleteAction(false)).toBe(false);
  });

  it("cardul: suprafața și etajul, numai ce este completat", () => {
    expect(propertyCardFacts({ surface: 54, floor: 3, building_floors: 8 })).toBe("54 mp, etaj 3 din 8");
    expect(propertyCardFacts({ surface: 58, floor: 0, building_floors: 4 })).toBe("58 mp, parter");
    expect(propertyCardFacts({ surface: 40, floor: 2, building_floors: null })).toBe("40 mp, etaj 2");
    expect(propertyCardFacts({ surface: null, floor: -1 })).toBe("demisol");
    expect(propertyCardFacts({ surface: 1200, floor: null })).toBe("1.200 mp");
    expect(propertyCardFacts({ surface: null, floor: null })).toBe("");
    expect(propertyCardFacts({ surface: 30, floor: 9, building_floors: 4 })).toBe("30 mp, etaj 9");
  });

  it("cardul: prețul, cu «/ lună» la închiriere și nimic când lipsește", () => {
    expect(propertyCardPrice({ price: 78500, currency: "EUR", transaction_kind: "sale" })).toBe("78.500 €");
    expect(propertyCardPrice({ price: 450, currency: null, transaction_kind: "rent" })).toBe("450 € / lună");
    expect(propertyCardPrice({ price: 0, currency: "RON", transaction_kind: "sale" })).toBe("0 RON");
    expect(propertyCardPrice({ price: null, currency: "EUR", transaction_kind: "rent" })).toBeNull();
  });

  it("cardul: eticheta stării are culoarea din model", () => {
    expect(propertyCardTag({ status: "active", transaction_kind: "sale" })).toEqual({ label: "Activ", color: "#4fd1a5" });
    expect(propertyCardTag({ status: "active", transaction_kind: "rent" })).toEqual({ label: "De închiriat", color: "#6fc2ff" });
    expect(propertyCardTag({ status: "reserved", transaction_kind: "rent" })).toEqual({ label: "Rezervat", color: "#ffc94d" });
    expect(propertyCardTag({ status: "draft", transaction_kind: "rent" })).toEqual({ label: "Ciornă", color: "#9fb4c8" });
    expect(propertyCardTag({ status: "necunoscut", transaction_kind: "sale" }).label).toBe("necunoscut");
  });

  it("etichetele colorate păstrează contrastul 4,5 în ambele teme, și pe cardul de sub mouse", () => {
    const css = readFileSync("src/styles.css", "utf8");
    const share = (rule: RegExp) => Number(css.match(rule)?.[1]) / 100;
    const dark = share(/\.hb-tag \{[^}]*color: color-mix\(in srgb, var\(--k\) (\d+)%, var\(--foreground\)\)/);
    const light = share(/html\.app-ui:not\(\.dark\) \.hb-tag \{ color: color-mix\(in srgb, var\(--k\) (\d+)%, var\(--foreground\)\)/);
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const mix = (a: number[], b: number[], p: number) => a.map((v, i) => v * p + (b[i] as number) * (1 - p));
    const lum = (c: number[]) => {
      const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m) as [number, number]; return (x + 0.05) / (y + 0.05); };
    const colors = new Set([
      ...Object.values(LEAD_STAGE_COLORS),
      ...PROPERTY_STATUSES.flatMap((status) => ["sale", "rent"].map((transaction_kind) => propertyCardTag({ status, transaction_kind }).color)),
    ]);
    const themes: [number, string, string[]][] = [[dark, "#e6eaee", ["#1e3141", "#273d4f"]], [light, "#0e1e2b", ["#ffffff", "#e6eaee"]]];
    for (const [part, text, surfaces] of themes) {
      expect(part).toBeGreaterThan(0);
      for (const color of colors) for (const surface of surfaces) {
        expect(contrast(mix(rgb(color), rgb(text), part), mix(rgb(color), rgb(surface), 0.2)), `${color} pe ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
