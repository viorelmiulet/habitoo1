// ST2: `urn:concept:type` pe categoriile de birouri și spații comerciale. Fără apeluri la Storia.
import { describe, expect, it } from "vitest";
import { STORIA_STORE_TYPE_REFUSED, storiaAttributesFor } from "./attributes";
import { storiaAttributeSpec } from "./taxonomy-snapshot";
import type { PropertyRow } from "@/lib/site-feed/mapper";

const TYPE = "urn:concept:type";
const STORE_CATEGORIES = ["urn:concept:stores-for-rent", "urn:concept:stores-for-sale"] as const;
const office = (building_type: string | null): PropertyRow =>
  ({ property_type: "office", building_type, usable_surface: 50, floor: 2, building_floors: 8, build_year: 2010 }) as unknown as PropertyRow;
const typeEntries = (p: PropertyRow, category: string) => storiaAttributesFor(p, category, "primary").filter((a) => a.urn === TYPE);

// Ieșirea codului dinaintea ST2 pentru apartamentul de mai jos (înregistrată înainte de modificare).
const APARTMENT_BEFORE = [
  { urn: "urn:concept:net-area-m2", value: "78" },
  { urn: "urn:concept:number-of-rooms", value: "urn:concept:3" },
  { urn: "urn:concept:market", value: "urn:concept:secondary" },
  { urn: "urn:concept:construction-year", value: "2010" },
  { urn: "urn:concept:building-floors", value: "8" },
  { urn: "urn:concept:floor", value: "urn:concept:2nd-floor" },
  { urn: "urn:concept:building-type", value: "urn:concept:block" },
  { urn: "urn:concept:house-type", value: "urn:concept:semidetached" },
];

describe("ST2 — tipul clădirii la birouri și spații comerciale", () => {
  it("taxonomia cere o singură valoare (`select`) și listează `block`, pe care Storia o respinge", () => {
    for (const category of STORE_CATEGORIES) {
      const spec = storiaAttributeSpec(category, TYPE);
      expect(spec?.type).toBe("select");
      expect(spec?.mandatory).toBe(false);
      expect(spec?.values).toContain("urn:concept:block");
    }
    expect(STORIA_STORE_TYPE_REFUSED).toEqual(["urn:concept:block"]);
  });

  it("birou în bloc: valoarea respinsă de Storia nu se trimite, tipul clădirii rămâne", () => {
    for (const category of STORE_CATEGORIES) {
      const attributes = storiaAttributesFor(office("Bloc"), category, "primary");
      expect(attributes.filter((a) => a.urn === TYPE)).toEqual([]);
      expect(attributes).toContainEqual({ urn: "urn:concept:building-type", value: "urn:concept:block" });
      expect(attributes).toContainEqual({ urn: "urn:concept:net-area-m2", value: "50" });
    }
  });

  it("birou în imobil de birouri: o singură intrare, cu valoare permisă de taxonomie", () => {
    for (const category of STORE_CATEGORIES) {
      const entries = typeEntries(office("Imobil de birouri"), category);
      expect(entries).toEqual([{ urn: TYPE, value: "urn:concept:office-building" }]);
      expect(storiaAttributeSpec(category, TYPE)?.values).toContain(entries[0]?.value);
    }
  });

  it("mai mulți candidați (casă): cel mult o valoare, cea permisă", () => {
    expect(typeEntries(office("Casă"), "urn:concept:stores-for-rent")).toEqual([{ urn: TYPE, value: "urn:concept:private-house" }]);
  });

  it("tip necunoscut sau necompletat: atributul lipsește", () => {
    for (const value of ["Hală metalică", "", null]) {
      expect(typeEntries(office(value), "urn:concept:stores-for-rent")).toEqual([]);
    }
  });

  it("apartament: conținut identic cu cel de până acum", () => {
    const apartment = { property_type: "apartment", building_type: "Bloc", layout: "Semidecomandat", rooms: 3, usable_surface: 78, built_surface: 90, floor: 2, building_floors: 8, build_year: 2010 } as unknown as PropertyRow;
    expect(storiaAttributesFor(apartment, "urn:concept:apartments-for-sale", "secondary")).toEqual(APARTMENT_BEFORE);
  });
});
