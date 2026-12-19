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

import { leadRequestProblem, toMobileCheck, toMobileLeadInsight } from "./mobile-ai";

describe("analiza lead-ului pe telefon", () => {
  const row = {
    id: "11111111-1111-4111-8111-111111111111",
    updated_at: "2026-12-19T20:15:00.123456+00:00",
    intent: "viewing",
    score: 82,
    score_reason: "A cerut o vizionare.",
    draft: "Bună ziua, ne-ați contactat pentru această ofertă.",
    request_id: null,
    request_created: false,
    changes_applied_at: null,
    proposed_changes: [
      { field: "kind", value: "buy", text: "Clientul a menționat vrea să cumpere", evidence: "vreau să cumpăr" },
      { field: "budget_max", value: 120000, text: "Clientul a menționat buget max 120.000 €" },
    ],
  };

  it("arată doar propunerile cu dovadă din conversație și intenția în cuvinte", () => {
    const insight = toMobileLeadInsight(row);
    expect(insight.changes).toEqual([{ field: "kind", text: "Clientul a menționat vrea să cumpere", evidence: "vreau să cumpăr" }]);
    expect(insight.intent).toBe("vrea vizionare");
    expect(insight.analyzedAt).toBe("2026-12-19T20:15:00.123Z");
    expect(insight.hasRequest).toBe(false);
  });

  it("nu mai propune nimic după confirmare și nu numește intenția „altceva”", () => {
    const insight = toMobileLeadInsight({ ...row, intent: "other", changes_applied_at: "2026-12-19T21:00:00Z", draft: "  " });
    expect(insight.changes).toEqual([]);
    expect(insight.intent).toBeNull();
    expect(insight.draft).toBeNull();
  });

  it("cere tipul la o cerere nouă și moneda lângă buget, ca butonul de pe site", () => {
    const changes = [{ field: "kind" }, { field: "budget_max" }, { field: "currency" }, { field: "rooms_min" }];
    expect(leadRequestProblem([], { hasRequest: false, changes })).toBe("Bifează cel puțin o propunere.");
    expect(leadRequestProblem(["rooms_min"], { hasRequest: false, changes })).toContain("tip");
    expect(leadRequestProblem(["rooms_min"], { hasRequest: true, changes })).toBeNull();
    expect(leadRequestProblem(["kind", "budget_max"], { hasRequest: false, changes })).toContain("monedă");
    expect(leadRequestProblem(["kind", "budget_max", "currency"], { hasRequest: false, changes })).toBeNull();
  });

  it("refuză o propunere care nu e în analiza stocată", () => {
    expect(leadRequestProblem(["kind", "areas"], { hasRequest: false, changes: [{ field: "kind" }] })).toContain("s-au schimbat");
  });
});

describe("verificarea anunțului pe telefon", () => {
  it("trimite nota și problemele, fără țintele formularului de pe site", () => {
    const check = toMobileCheck({ score: 65, issues: [{ severity: "required", message: "Lipsește prețul.", field: "Preț", tab: "details", target: "price" } as never] });
    expect(check).toEqual({ score: 65, issues: [{ severity: "required", message: "Lipsește prețul.", field: "Preț" }] });
  });
});
