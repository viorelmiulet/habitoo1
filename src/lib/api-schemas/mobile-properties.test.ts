import { describe, expect, it } from "vitest";

import { PropertyListItem, PropertySummary } from "@/lib/api-schemas/mobile";

const summary = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Apartament 2 camere, bloc nou",
  zone: "Parcul Teilor",
  address: "Strada Salcâmilor 21, București",
  deal: "sale" as const,
  price: 94500,
  currency: "EUR",
  rooms: 2,
  area: 56,
  status: "active" as const,
  photoUrl: null,
};
const extras = { reference: "HB-10104", floor: "2 din 6", portalCount: 5, newLeads: 1 };

describe("o proprietate din lista telefonului", () => {
  it("referința și etajul pot lipsi", () => {
    const parsed = PropertyListItem.parse({ ...summary, ...extras, reference: null, floor: null });
    expect(parsed.reference).toBeNull();
    expect(parsed.floor).toBeNull();
    expect(PropertyListItem.parse({ ...summary, ...extras })).toEqual({ ...summary, ...extras });
  });

  it("numărul de portaluri și lead-urile noi sunt numere obligatorii", () => {
    expect(PropertyListItem.parse({ ...summary, ...extras, portalCount: 0, newLeads: 0 })).toMatchObject({ portalCount: 0, newLeads: 0 });
    expect(PropertyListItem.safeParse({ ...summary, ...extras, portalCount: null }).success).toBe(false);
    expect(PropertyListItem.safeParse({ ...summary, ...extras, newLeads: "1" }).success).toBe(false);
    expect(PropertyListItem.safeParse(summary).success).toBe(false);
  });

  it("câmpurile vechi rămân, în aceeași ordine", () => {
    const old = Object.keys(PropertySummary.shape);
    expect(old).toEqual(["id", "title", "zone", "address", "deal", "price", "currency", "rooms", "area", "status", "photoUrl"]);
    expect(Object.keys(PropertyListItem.shape).slice(0, old.length)).toEqual(old);
    expect(Object.keys(PropertyListItem.shape).slice(old.length)).toEqual(["reference", "floor", "portalCount", "newLeads"]);
  });

  it("rezumatul unei proprietăți nu are câmpurile noi", () => {
    for (const key of Object.keys(extras)) expect(Object.keys(PropertySummary.shape)).not.toContain(key);
    expect(PropertySummary.parse({ ...summary, ...extras })).toEqual(summary);
  });
});
