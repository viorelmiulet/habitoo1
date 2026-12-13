import { describe, expect, it } from "vitest";
import type { HouseraSchema } from "./schema";
import {
  HOUSERA_COMPLEX_DELIVERY_PAST, HOUSERA_COMPLEX_FLOORS_MISSING, HOUSERA_COMPLEX_HOUSE_REGIME_MISSING, HOUSERA_COMPLEX_NO_COMPLETE_TYPE,
  HOUSERA_COMPLEX_STAGE_MISSING, houseraComplexDevelopmentId, houseraComplexRef, mapDevelopmentToHouseraComplex,
  type HouseraComplexDevelopment, type HouseraComplexUnit,
} from "./complex-mapper";

const ALL = ["apartment", "house", "complex", "land"];
const field = (type: string, types: string[] = ALL, values?: string[]) => ({ type, types, ...(values ? { values: values.map((code) => ({ code })) } : {}) });
const schema: HouseraSchema = {
  types: [{ code: "complex", transactions: ["sale", "rent"], subtypes: [] }, { code: "apartment", transactions: ["sale", "rent"] }],
  currencies: ["EUR", "RON"],
  features: [],
  fields: {
    county: field("text"), area: field("text"), country: field("country"), price: field("integer"), price_currency: field("currency"),
    year_built: field("integer"),
    complex_mode: field("code", ["complex"], ["blocks", "houses", "offices"]),
    project_stage: field("code", ["complex"], ["launch", "under_construction", "finished", "mixed"]),
    top_level: field("code", ["complex"], ["none", "attic", "roof_space"]),
    reg_p: field("integer", ["complex"]), reg_e: field("integer", ["complex"]), reg_s: field("integer", ["complex"]), reg_d: field("integer", ["complex"]),
    delivery_quarter: field("integer", ["complex"]), delivery_year: field("integer", ["complex"]),
    unit_types: field("objects", ["complex"]),
    underground_levels: field("codes", ["house"], ["basement", "semi_basement", "none"]),
  },
};
const ID = "11111111-2222-4333-8444-555555555555";
const now = new Date("2026-12-13T07:00:00Z");
const dev = (over: Partial<HouseraComplexDevelopment> = {}): HouseraComplexDevelopment => ({
  id: ID, name: "Ansamblul Nord Residence", description: "Două blocuri cu parter și opt etaje, la zece minute de parc, cu parcare subterană și spații verzi.",
  city: "Iași", county: "Iași", district: "Copou", street: "Strada Sărărie", street_number: "40", address: null,
  lat: 47.1712, lng: 27.5749, location_precise: true, construction_stage: "În construcție", delivery_date: "2027-11-15",
  floors_count: 8, total_units: null, area_from: null, area_to: null, price_from: null, currency: "EUR", ...over,
});
const unit = (over: Partial<HouseraComplexUnit> = {}): HouseraComplexUnit => ({
  property_type: "apartment", category: null, status: "active", deleted_at: null, for_sale: true, rooms: 2, usable_surface: 54, surface: null,
  built_surface: null, price: null, sale_price: 72000, currency: "EUR", sale_currency: "EUR", building_floors: 8, has_attic: false, has_basement: false, has_semi_basement: false, ...over,
});
const map = (d = dev(), units: HouseraComplexUnit[] = [unit()]) => mapDevelopmentToHouseraComplex(d, units, schema, { now });

describe("ansamblul Housera (type: complex)", () => {
  it("blocuri în construcție cu livrare în viitor: payload complet, fără price", () => {
    const r = map(dev(), [
      unit({ property_type: "studio", rooms: 1, usable_surface: 42, sale_price: 61000 }),
      unit({ property_type: "studio", rooms: null, usable_surface: 38, sale_price: 59000 }),
      unit({ usable_surface: 60, sale_price: 80000 }),
      unit({ usable_surface: 54, sale_price: 72000 }),
      unit({ usable_surface: 57, sale_price: null, for_sale: false, price: 500 }),
      unit({ rooms: 3, usable_surface: 75, sale_price: 99000 }),
      unit({ category: "Penthouse", rooms: 4, usable_surface: 120, sale_price: 189000 }),
      unit({ property_type: "office", rooms: 3, usable_surface: 90, sale_price: 150000 }),
      unit({ status: "archived", rooms: 5, usable_surface: 200, sale_price: 1 }),
      unit({ deleted_at: "2026-01-01T00:00:00Z", rooms: 6, usable_surface: 300, sale_price: 1 }),
    ]);
    expect(r.errors).toEqual([]);
    expect(r.externalRef).toBe(`dev-${ID}`);
    expect(r.payload).toEqual({
      type: "complex", transaction: "sale", title: "Ansamblul Nord Residence", description: dev().description, content_locale: "ro",
      latitude: 47.1712, longitude: 27.5749, city: "Iași", county: "Iași", area: "Copou", street: "Strada Sărărie", street_number: "40",
      location_precision: "exact", country: "RO", complex_mode: "blocks", reg_p: 1, reg_e: 8, reg_s: 0, reg_d: 0, top_level: "none",
      project_stage: "under_construction", delivery_quarter: 4, delivery_year: 2027, price_currency: "EUR",
      unit_types: [
        { kind: "studio", rooms: 1, area_sqm: 38, area_sqm_to: 42, units_count: 2, price_from: 59000 },
        { kind: "apartment", rooms: 2, area_sqm: 54, area_sqm_to: 60, units_count: 3, price_from: 72000 },
        { kind: "apartment", rooms: 3, area_sqm: 75, units_count: 1, price_from: 99000 },
        { kind: "penthouse", rooms: 4, area_sqm: 120, units_count: 1, price_from: 189000 },
        { kind: "office", area_sqm: 90, units_count: 1, price_from: 150000 },
      ],
    });
    expect(r.payload).not.toHaveProperty("price");
    expect(r.payload).not.toHaveProperty("complex");
    expect(r.payload).not.toHaveProperty("unit_ref");
  });

  it("trimestrul curent este acceptat, iar «Proiect» devine launch", () => {
    const r = map(dev({ construction_stage: "Proiect", delivery_date: "2026-10-01" }));
    expect(r.errors).toEqual([]);
    expect(r.payload).toMatchObject({ project_stage: "launch", delivery_quarter: 4, delivery_year: 2026 });
  });

  it("finalizat: year_built din anul livrării, fără trimestru", () => {
    const r = map(dev({ construction_stage: "Finalizată", delivery_date: "2024-06-30" }));
    expect(r.errors).toEqual([]);
    expect(r.payload).toMatchObject({ project_stage: "finished", year_built: 2024 });
    expect(r.payload).not.toHaveProperty("delivery_quarter");
    expect(r.payload).not.toHaveProperty("delivery_year");
    expect(map(dev({ construction_stage: "La cheie", delivery_date: null })).payload).not.toHaveProperty("year_built");
  });

  it("stadiu lipsă, etaje lipsă și livrare în trecut blochează local", () => {
    expect(map(dev({ construction_stage: null })).errors).toEqual([HOUSERA_COMPLEX_STAGE_MISSING]);
    expect(map(dev({ construction_stage: "  " })).errors).toEqual([HOUSERA_COMPLEX_STAGE_MISSING]);
    expect(map(dev({ floors_count: null })).errors).toEqual([HOUSERA_COMPLEX_FLOORS_MISSING]);
    expect(HOUSERA_COMPLEX_FLOORS_MISSING).toBe("Numărul de etaje al ansamblului lipsește: completează «Etaje» în fișa ansamblului.");
    expect(map(dev({ delivery_date: "2026-09-30" })).errors).toEqual([HOUSERA_COMPLEX_DELIVERY_PAST]);
    expect(map(dev({ delivery_date: null })).errors).toEqual(["Termenul de livrare al ansamblului lipsește: completează «Data livrării» în fișa ansamblului."]);
    const past = map(dev({ delivery_date: "2026-09-30" }));
    expect(past.payload).not.toHaveProperty("delivery_quarter");
  });

  it("fără niciun rând complet: eroare blocantă", () => {
    expect(map(dev(), [unit({ sale_price: null, price: null })]).errors).toEqual([HOUSERA_COMPLEX_NO_COMPLETE_TYPE]);
    expect(map(dev(), [unit({ usable_surface: null })]).errors).toEqual([HOUSERA_COMPLEX_NO_COMPLETE_TYPE]);
    expect(map(dev(), []).errors).toEqual([HOUSERA_COMPLEX_NO_COMPLETE_TYPE]);
    expect(HOUSERA_COMPLEX_NO_COMPLETE_TYPE).toContain("Ansamblul nu are nicio unitate cu suprafață, preț și număr de unități");
  });

  it("fără unități: un singur rând din datele ansamblului", () => {
    const r = map(dev({ area_from: 38, area_to: 120, price_from: 59000, total_units: 68 }), []);
    expect(r.errors).toEqual([]);
    expect(r.payload["unit_types"]).toEqual([{ kind: "apartment", area_sqm: 38, area_sqm_to: 120, units_count: 68, price_from: 59000 }]);
    const landOnly = map(dev({ area_from: 40, area_to: 40, price_from: 50000, total_units: 3 }), [unit({ property_type: "land" })]);
    expect(landOnly.payload["unit_types"]).toEqual([{ kind: "apartment", area_sqm: 40, units_count: 3, price_from: 50000 }]);
  });

  it("case: complex_mode houses, suprafața construită și înălțimea pe fiecare rând, fără regim de bloc", () => {
    const house = (over: Partial<HouseraComplexUnit> = {}) => unit({ property_type: "house", rooms: 4, usable_surface: 100, built_surface: 120, sale_price: 145000, building_floors: 1, has_attic: true, ...over });
    const r = map(dev({ floors_count: null }), [house(), house({ built_surface: 135, sale_price: 150000 }), house({ property_type: "villa", rooms: 5, built_surface: 180, sale_price: 210000, has_attic: false, has_semi_basement: true })]);
    expect(r.errors).toEqual([]);
    expect(r.payload).toMatchObject({ complex_mode: "houses" });
    expect(r.payload).not.toHaveProperty("reg_e");
    expect(r.payload["unit_types"]).toEqual([
      { kind: "house", rooms: 4, area_sqm: 120, area_sqm_to: 135, units_count: 2, price_from: 145000, total_floors: 1, underground_levels: ["none"], attic: "attic" },
      { kind: "villa", rooms: 5, area_sqm: 180, units_count: 1, price_from: 210000, total_floors: 1, underground_levels: ["semi_basement"], attic: "none" },
    ]);
    expect(map(dev({ floors_count: null }), [house({ building_floors: null })]).errors).toEqual([HOUSERA_COMPLEX_HOUSE_REGIME_MISSING]);
  });

  it("titlul vine din nume cu regulile anunțurilor, iar locația aproximativă nu trimite numărul", () => {
    const r = map(dev({ name: "Nord", description: "Sunați la 0722 123 456.", location_precise: false, street: null, address: null }));
    expect(r.errors).toEqual(["Numele ansamblului trebuie să aibă cel puțin 10 caractere.", "Descrierea ansamblului trebuie să aibă cel puțin 30 de caractere (fără date de contact).", "Strada lipsește."]);
    const approx = map(dev({ location_precise: false, city: "Sector 3", county: "Bucuresti", district: null }));
    expect(approx.errors).toEqual([]);
    expect(approx.payload).toMatchObject({ location_precision: "approximate", city: "București", county: "București", area: "Sector 3", street: "Strada Sărărie" });
    expect(approx.payload).not.toHaveProperty("street_number");
    expect(approx.payload["latitude"]).not.toBe(47.1712);
  });

  it("trimite doar câmpuri și coduri din nomenclator", () => {
    const narrow: HouseraSchema = { ...schema, fields: { ...schema.fields, project_stage: field("code", ["complex"], ["finished"]) } };
    const { top_level: _top, reg_s: _regS, ...rest } = narrow.fields;
    const r = mapDevelopmentToHouseraComplex(dev(), [unit()], { ...narrow, fields: rest }, { now });
    expect(r.errors).toEqual(["Stadiul ansamblului „În construcție” nu are corespondent în Housera. Alege alt stadiu în fișa ansamblului."]);
    expect(r.payload).not.toHaveProperty("top_level");
    expect(r.payload).not.toHaveProperty("reg_s");
    expect(mapDevelopmentToHouseraComplex(dev(), [unit()], { ...schema, types: schema.types.filter((t) => t.code !== "complex") }, { now }).errors).toEqual(["Nomenclatorul Housera nu acceptă ansambluri de vânzare."]);
  });

  it("referința dev-<id> se recunoaște, cea a unui anunț nu", () => {
    expect(houseraComplexDevelopmentId(houseraComplexRef(ID))).toBe(ID);
    expect(houseraComplexDevelopmentId(`${ID}-sale`)).toBeNull();
    expect(houseraComplexDevelopmentId(null)).toBeNull();
  });
});
