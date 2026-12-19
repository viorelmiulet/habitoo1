import { describe, expect, it } from "vitest";

import { PropertyFields } from "@/lib/api-schemas/mobile";
import { coverFirst, NO_TRANSACTION_MESSAGE, photoPathBelongs, portalSelections, propertyColumns, propertyFormValues, propertySaveProblem, type MobilePropertyFields } from "@/lib/mobile-property";

const base: MobilePropertyFields = PropertyFields.parse({
  title: "Apartament 2 camere, Titan",
  propertyType: "apartment",
  forSale: true,
  forRent: false,
  salePrice: 85000,
  saleCurrency: "EUR",
  rentPrice: null,
  rentCurrency: "EUR",
  rooms: 2,
  bathrooms: 1,
  usableSurface: 54,
  landSurface: null,
  floorLabel: "Etaj 3",
  floor: null,
  buildingFloors: 10,
  buildYear: 2019,
  locality: { name: "Sector 3", county: "București", sirutaCode: 179169, uatSirutaCode: 179132, countySirutaCode: 403 },
  district: "Titan",
  address: "Str. Liviu Rebreanu 10",
  description: "",
  internalNotes: "",
  ownerContactId: null,
  commission: " 2% ",
  landType: null,
  streetFrontage: null,
  streetSurface: null,
});

describe("proprietăți din aplicația de telefon", () => {
  it("scrie aceleași coloane ca formularul de pe site", () => {
    const columns = propertyColumns(base, null);
    expect(columns).toMatchObject({
      title: "Apartament 2 camere, Titan",
      property_type: "apartment",
      for_sale: true,
      for_rent: false,
      sale_price: 85000,
      rent_price: null,
      transaction_kind: "sale",
      price: 85000,
      currency: "EUR",
      city: "Sector 3",
      county: "București",
      locality_siruta_code: 179169,
      uat_siruta_code: 179132,
      county_siruta_code: 403,
      district: "Titan",
      description: null,
      commission: "2%",
    });
    // Câmpurile de teren nu se ating la alte tipuri de proprietate.
    expect(columns).not.toHaveProperty("destination");
    expect(columns).not.toHaveProperty("street_arrangement");
  });

  it("închirierea singură devine tranzacția principală", () => {
    const columns = propertyColumns({ ...base, forSale: false, forRent: true, rentPrice: 500, rentCurrency: "RON" }, null);
    expect(columns).toMatchObject({ transaction_kind: "rent", price: 500, currency: "RON", sale_price: null });
  });

  it("refuză salvarea fără tip de tranzacție", () => {
    expect(propertySaveProblem({ ...base, forSale: false, forRent: false })).toBe(NO_TRANSACTION_MESSAGE);
    expect(propertySaveProblem(base)).toBeNull();
  });

  it("la teren cere tipul, frontul stradal și amenajarea străzii și păstrează restul bifelor străzii", () => {
    const land = { ...base, propertyType: "land" as const };
    expect(propertySaveProblem(land)).toBe("Terenul nu poate fi salvat. Alege tipul terenului. Completează frontul stradal, în metri. Alege amenajarea străzii.");
    const complete = { ...land, landType: "Construibil", streetFrontage: 18, streetSurface: "Asfaltate" };
    expect(propertySaveProblem(complete)).toBeNull();
    expect(propertyColumns(complete, ["Pietruite", "Iluminat stradal"])).toMatchObject({
      destination: "Construibil",
      street_frontage: 18,
      street_arrangement: ["Asfaltate", "Iluminat stradal"],
    });
  });

  it("citește un anunț vechi, cu preț și tranzacție simple", () => {
    const values = propertyFormValues({ title: "Garsonieră", property_type: "studio", transaction_kind: "rent", price: 350, currency: "EUR", city: "Cluj-Napoca", county: "Cluj", street_arrangement: ["Betonate"] });
    expect(values).toMatchObject({ forSale: false, forRent: true, rentPrice: 350, salePrice: null, streetSurface: "Betonate" });
    expect(values.locality).toEqual({ name: "Cluj-Napoca", county: "Cluj", sirutaCode: null, uatSirutaCode: null, countySirutaCode: null });
  });

  it("coperta aleasă trece prima, restul își păstrează ordinea", () => {
    expect(coverFirst(["a", "b", "c"], "c")).toEqual(["c", "a", "b"]);
    expect(coverFirst(["a", "b"], "x")).toEqual(["a", "b"]);
  });

  it("acceptă doar poze JPEG din folderul proprietății", () => {
    expect(photoPathBelongs("org/prop/1-mobil-ab.jpg", "org", "prop")).toBe(true);
    expect(photoPathBelongs("org/alta/1.jpg", "org", "prop")).toBe(false);
    expect(photoPathBelongs("org/prop/../alta/1.jpg", "org", "prop")).toBe(false);
    expect(photoPathBelongs("org/prop/1.png", "org", "prop")).toBe(false);
  });

  it("trimite la coadă bifele cerute, păstrează promovarea și sare portalurile programate sau indisponibile", () => {
    const cells = [
      { portalId: "a", availability: "available", selected: true, promotionFlag: true, promoted: true },
      { portalId: "b", availability: "available", selected: false, promotionFlag: false, promoted: false },
      { portalId: "c", availability: "available", selected: true, promotionFlag: false, promoted: false },
      { portalId: "d", availability: "coming_soon", selected: false, promotionFlag: false, promoted: false },
    ];
    expect(portalSelections(cells, [{ portalId: "b", enabled: true }, { portalId: "d", enabled: true }], new Set(["c"]))).toEqual([
      { portalId: "a", enabled: true, promoted: true },
      { portalId: "b", enabled: true },
    ]);
    expect(portalSelections(cells, [{ portalId: "a", enabled: false }], new Set())[0]).toEqual({ portalId: "a", enabled: false, promoted: false });
  });
});
