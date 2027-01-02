// MA2: butonul „+ TVA” în aplicația de telefon — ce se scrie la salvare și ce se întoarce. Doar date inventate.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { PropertyFields, PropertyForm, PropertySummary } from "@/lib/api-schemas/mobile";
import { toPropertySummary, type PropertyRow } from "@/lib/mobile-api.server";
import { propertyColumns, propertyFormValues } from "@/lib/mobile-property";
import { PLUS_VAT_LABEL, pricePlusVat, withPlusVat } from "@/lib/price-vat";

/** Ce trimite o aplicație instalată dinainte de MA2: fără `pricePlusVat`. */
const OLD_APP = {
  title: "Apartament inventat, 2 camere", propertyType: "apartment", forSale: true, forRent: false, salePrice: 85000, saleCurrency: "EUR", rentPrice: null, rentCurrency: "EUR",
  rooms: 2, bathrooms: 1, usableSurface: 54, landSurface: null, floorLabel: null, floor: 3, buildingFloors: 8, buildYear: 2019, locality: null, district: "", address: "",
  description: "", internalNotes: "", ownerContactId: null, commission: "", landType: null, streetFrontage: null, streetSurface: null,
} as const;

describe("MA2 salvarea de pe telefon", () => {
  it("butonul apăsat scrie `price_plus_vat: true`, neapăsat scrie `false`", () => {
    expect(propertyColumns(PropertyFields.parse({ ...OLD_APP, pricePlusVat: true }), null)).toMatchObject({ price_plus_vat: true, sale_price: 85000 });
    expect(propertyColumns(PropertyFields.parse({ ...OLD_APP, pricePlusVat: false }), null)).toMatchObject({ price_plus_vat: false });
  });

  it("versiunea veche, fără câmp, este primită și nu atinge coloana: oferta cu „+ TVA” rămâne cu „+ TVA”", () => {
    const fields = PropertyFields.parse(OLD_APP);
    expect("pricePlusVat" in fields ? fields.pricePlusVat : undefined).toBeUndefined();
    const patch = propertyColumns(fields, null);
    expect(Object.keys(patch)).not.toContain("price_plus_vat");
    // Rândul salvat: actualizarea scrie numai coloanele din `patch`.
    const saved: Record<string, unknown> = { price_plus_vat: true, vat_included: false, ...patch };
    expect(pricePlusVat(saved)).toBe(true);
    expect(saved.sale_price).toBe(85000);
    // Și peste o ofertă fără „+ TVA” rămâne fără.
    expect(pricePlusVat({ price_plus_vat: false, ...patch })).toBe(false);
  });

  it("nicio scriere de pe telefon nu folosește `vat_included`", () => {
    for (const fields of [OLD_APP, { ...OLD_APP, pricePlusVat: true }, { ...OLD_APP, pricePlusVat: false }]) {
      expect(Object.keys(propertyColumns(PropertyFields.parse(fields), null))).not.toContain("vat_included");
    }
  });

  it("salvarea și adăugarea scriu exact coloanele din `propertyColumns`", () => {
    const update = readFileSync("src/routes/api/public/mobile/properties.$id.ts", "utf8");
    expect(update).toContain("const patch: Record<string, unknown> = propertyColumns(fields, before.street_arrangement);");
    expect(update).not.toContain("price_plus_vat");
    const create = readFileSync("src/routes/api/public/mobile/properties.ts", "utf8");
    expect(create).toContain("...propertyColumns(input, null),");
    expect(create).not.toContain("price_plus_vat");
  });

  it("completarea cu AI și Habi de pe telefon nu scriu și nu propun butonul", () => {
    for (const file of ["src/lib/mobile-autofill.ts", "src/lib/mobile-ai.ts", "src/routes/api/public/mobile/ai.ts", "src/routes/api/public/mobile/habi.ts"]) {
      let source = "";
      try { source = readFileSync(file, "utf8"); } catch { continue; }
      expect([file, /price_plus_vat|pricePlusVat/.test(source)]).toEqual([file, false]);
    }
  });
});

describe("MA2 ce primește telefonul", () => {
  const row = (over: Partial<PropertyRow>): PropertyRow => ({
    id: "00000000-0000-4000-8000-000000000001", title: "Apartament inventat", description: "Text", district: "Zona Unu", city: "Orașul Fictiv", address: null, street: null, street_number: null,
    transaction_kind: "sale", price: 85000, currency: "EUR", rooms: 2, usable_surface: 54, surface: null, status: "active", ...over,
  });

  it("lista și fișa primesc `pricePlusVat` din coloană; fără coloană este false", () => {
    expect(toPropertySummary(row({ price_plus_vat: true }), null).pricePlusVat).toBe(true);
    expect(toPropertySummary(row({ price_plus_vat: false }), null).pricePlusVat).toBe(false);
    expect(toPropertySummary(row({}), null).pricePlusVat).toBe(false);
    expect(PropertySummary.parse(toPropertySummary(row({ price_plus_vat: true }), null)).pricePlusVat).toBe(true);
  });

  it("formularul întoarce starea butonului", () => {
    expect(propertyFormValues({ title: "A", for_sale: true, sale_price: 85000, price_plus_vat: true }).pricePlusVat).toBe(true);
    expect(propertyFormValues({ title: "A", for_sale: true, sale_price: 85000, price_plus_vat: false }).pricePlusVat).toBe(false);
    expect(propertyFormValues({ title: "A", for_sale: true, sale_price: 85000 }).pricePlusVat).toBe(false);
  });

  it("câmpul este opțional în ce primește și în ce întoarce serverul", () => {
    expect(PropertyFields.shape.pricePlusVat.safeParse(undefined).success).toBe(true);
    expect(PropertyForm.shape.pricePlusVat.safeParse(undefined).success).toBe(true);
    expect(PropertySummary.shape.pricePlusVat.safeParse(undefined).success).toBe(true);
    expect(PropertyFields.safeParse({ ...OLD_APP, pricePlusVat: null }).success).toBe(false);
  });

  it("telefonul folosește aceleași cuvinte ca site-ul", () => {
    const phone = readFileSync("expo/lib/schedule.ts", "utf8");
    expect(phone).toContain(`export const PLUS_VAT_LABEL = "${PLUS_VAT_LABEL}";`);
    expect(withPlusVat("85.000 €", { price_plus_vat: true })).toBe("85.000 € + TVA");
  });
});
