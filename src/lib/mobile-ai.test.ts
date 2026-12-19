import { describe, expect, it } from "vitest";

import { descriptionSelection, descriptionValuesFromRow, textSaveProblem } from "./mobile-ai";

const row = {
  title: "Apartament 3 camere",
  property_type: "apartment",
  rooms: 3,
  usable_surface: 78,
  city: "București",
  district: "Titan",
  address: "Strada Liviu Rebreanu 14",
  description: "Text vechi cu telefon 0722 123 456",
  internal_notes: "proprietarul pleacă din țară",
  owner_contact_id: "x",
  for_sale: true,
  for_rent: false,
  sale_price: 128500,
  sale_currency: "EUR",
};

describe("descrierea AI de pe telefon", () => {
  it("trimite doar câmpurile formularului, niciodată descrierea veche, notițele sau proprietarul", () => {
    const values = descriptionValuesFromRow(row);
    expect(values).toMatchObject({ rooms: 3, usable_surface: 78, city: "București", transaction_kind: "sale", sale_price: 128500, rent_price: null });
    expect(values).not.toHaveProperty("description");
    expect(values).not.toHaveProperty("internal_notes");
    expect(values).not.toHaveProperty("owner_contact_id");
  });

  it("prețul și adresa exactă intră doar la cerere", () => {
    const values = descriptionValuesFromRow(row);
    const plain = descriptionSelection(values, { withPrice: false, withAddress: false });
    expect(plain.selected).toContain("rooms");
    expect(plain.selected).not.toContain("sale_price");
    expect(plain.selected).not.toContain("address");
    expect(plain.fields).not.toHaveProperty("sale_currency");
    const full = descriptionSelection(values, { withPrice: true, withAddress: true });
    expect(full.selected).toEqual(expect.arrayContaining(["sale_price", "address"]));
    expect(full.fields).toMatchObject({ sale_price: 128500, sale_currency: "EUR", address: "Strada Liviu Rebreanu 14" });
    expect(full.selected).not.toContain("rent_price");
  });

  it("un anunț vechi, cu un singur preț, își păstrează tranzacția", () => {
    const values = descriptionValuesFromRow({ title: "Garsonieră", transaction_kind: "rent", price: 420, currency: "EUR" });
    expect(values).toMatchObject({ transaction_kind: "rent", rent_price: 420, sale_price: null });
  });

  it("titlul rămâne obligatoriu la salvare", () => {
    expect(textSaveProblem("  ")).toBe("Titlul este obligatoriu.");
    expect(textSaveProblem("Apartament")).toBeNull();
  });
});
