import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { cleanFields, emptyFields, fieldsFromForm, plusVatPlacement, type PropertyForm } from "./listing";
import { propertyCardLabel } from "./properties";
import { price } from "./schedule";

// Invented values only.
test("the button is not pressed on a new property and travels with the form as the agent left it", () => {
  expect(emptyFields().pricePlusVat).toBe(false);
  expect(cleanFields({ ...emptyFields(), title: "Apartament inventat", pricePlusVat: true }).pricePlusVat).toBe(true);
  expect(cleanFields({ ...emptyFields(), title: "Apartament inventat", pricePlusVat: false }).pricePlusVat).toBe(false);
});

test("the saved state fills the form; an older server that does not say leaves it unsent", () => {
  const form = { ...emptyFields(), id: "1", status: "active", reference: "HB-1", ownerName: null, missing: null } as unknown as PropertyForm;
  expect(fieldsFromForm({ ...form, pricePlusVat: true }).pricePlusVat).toBe(true);
  const { pricePlusVat: _gone, ...older } = form;
  expect("pricePlusVat" in fieldsFromForm(older as PropertyForm)).toBe(false);
});

test("the button stands beside the sale price, and beside the rent only for a rent-only offer", () => {
  expect(plusVatPlacement({ forSale: true, forRent: false })).toBe("sale");
  expect(plusVatPlacement({ forSale: true, forRent: true })).toBe("sale");
  expect(plusVatPlacement({ forSale: false, forRent: true })).toBe("rent");
  expect(plusVatPlacement({ forSale: false, forRent: false })).toBe("sale");
});

test("the list, the property's screen and the shared offer say „+ TVA” only when the button is pressed", () => {
  expect(price(94500, "sale", "EUR", true)).toBe("94.500 € + TVA");
  expect(price(500, "rent", "EUR", true)).toBe("500 € + TVA / lună");
  expect(price(94500, "sale", "EUR", false)).toBe("94.500 €");
  expect(price(94500, "sale", "EUR")).toBe("94.500 €");
  expect(price(94500, "sale", "EUR", undefined)).toBe("94.500 €");
  expect(price(null, "sale", "EUR", true)).toBe("Preț nesetat");
  const cost = price(94500, "sale", "EUR", true);
  expect(propertyCardLabel({ title: "Apartament inventat", zone: "Zona Unu" } as never, cost)).toContain("94.500 € + TVA");
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  expect(read("app/(tabs)/properties.tsx")).toContain("price(property.price, property.deal, property.currency, property.pricePlusVat)");
  const sheet = read("app/property/[id].tsx");
  expect(sheet).toContain("price(property.price, property.deal, property.currency, property.pricePlusVat)");
  // The shared offer is built from the same words as the screen.
  expect(sheet).toMatch(/const lines = \[\s*\[property\.title, property\.zone\]\.filter\(Boolean\)\.join\(", "\),\s*cost,/);
});

test("only the agent presses the button: the AI screens never set it", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  for (const file of ["lib/ai.ts", "lib/habi.ts", "app/habi.tsx"]) expect([file, read(file).includes("pricePlusVat")]).toEqual([file, false]);
  expect(read("app/property-form.tsx").match(/set\("pricePlusVat"/g)).toHaveLength(1);
});
