import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { agencyCommissionDefaultsPatch, commissionFallbackHint, effectiveCommission } from "./property-commission";
import { PropertyCommissionHint } from "@/components/app/PropertyCommissionHint";

const agency = { default_commission_sale: "2%", default_commission_rent: "50% din chirie" };

describe("HS2a: comisionul efectiv al unui anunț", () => {
  it("anunț cu comision completat: se folosește cel de pe anunț, la vânzare și la închiriere", () => {
    for (const kind of ["sale", "rent"] as const) {
      expect(effectiveCommission({ commission: "3% + TVA" }, agency, kind)).toEqual({ value: "3% + TVA", source: "property" });
      expect(effectiveCommission({ commission: "3% + TVA" }, null, kind)).toEqual({ value: "3% + TVA", source: "property" });
    }
    // „0” înseamnă fără comision și e o valoare completată, nu un câmp gol.
    expect(effectiveCommission({ commission: "0" }, agency, "sale")).toEqual({ value: "0", source: "property" });
    expect(effectiveCommission({ commission: "  1 chirie " }, agency, "rent")).toEqual({ value: "1 chirie", source: "property" });
  });

  it("anunț fără comision: se folosește implicitul agenției pentru acea tranzacție", () => {
    for (const commission of [null, undefined, "", "   "]) {
      expect(effectiveCommission({ commission }, agency, "sale")).toEqual({ value: "2%", source: "agency" });
      expect(effectiveCommission({ commission }, agency, "rent")).toEqual({ value: "50% din chirie", source: "agency" });
    }
    expect(effectiveCommission({ commission: null }, { default_commission_sale: "0", default_commission_rent: null }, "sale")).toEqual({ value: "0", source: "agency" });
  });

  it("fără comision pe anunț și fără implicit pentru tranzacție: lipsă", () => {
    expect(effectiveCommission({ commission: null }, null, "sale")).toBeNull();
    expect(effectiveCommission({ commission: "" }, { default_commission_sale: "  ", default_commission_rent: null }, "sale")).toBeNull();
    // Implicitul unei tranzacții nu ține locul celeilalte.
    expect(effectiveCommission({ commission: null }, { default_commission_sale: "2%", default_commission_rent: null }, "rent")).toBeNull();
    expect(effectiveCommission({ commission: null }, { default_commission_sale: null, default_commission_rent: "1 chirie" }, "sale")).toBeNull();
  });

  it("formularul agenției salvează text curățat, gol = fără implicit, cel mult 120 de caractere", () => {
    expect(agencyCommissionDefaultsPatch({ default_commission_sale: " 2% ", default_commission_rent: "" })).toEqual({ default_commission_sale: "2%", default_commission_rent: null });
    expect(agencyCommissionDefaultsPatch({ default_commission_sale: "0", default_commission_rent: "50% din chirie" })).toEqual({ default_commission_sale: "0", default_commission_rent: "50% din chirie" });
    expect(() => agencyCommissionDefaultsPatch({ default_commission_sale: "x".repeat(121), default_commission_rent: "" })).toThrow("Comision implicit la vânzare");
  });
});

describe("HS2a: fișa anunțului arată ce comision se folosește când câmpul e gol", () => {
  const html = (props: Parameters<typeof PropertyCommissionHint>[0]) => renderToStaticMarkup(<PropertyCommissionHint {...props} />);

  it("anunț de vânzare sau de închiriere fără comision: implicitul tranzacției", () => {
    expect(html({ commission: "", forSale: true, forRent: false, agency })).toContain("Se folosește comisionul implicit al agenției: 2%<");
    expect(html({ commission: null, forSale: false, forRent: true, agency })).toContain("Se folosește comisionul implicit al agenției: 50% din chirie<");
  });

  it("agenție fără implicit: scrie că nu are", () => {
    expect(html({ commission: "", forSale: true, forRent: false, agency: null })).toContain(">Agenția nu are comision implicit<");
    expect(html({ commission: "", forSale: false, forRent: true, agency: { default_commission_sale: "2%", default_commission_rent: null } })).toContain(">Agenția nu are comision implicit<");
  });

  it("anunț de vânzare și închiriere: arată ambele, sau ce lipsește", () => {
    expect(commissionFallbackHint({ commission: null, forSale: true, forRent: true }, agency)).toBe("Se folosește comisionul implicit al agenției: 2% la vânzare, 50% din chirie la închiriere");
    expect(commissionFallbackHint({ commission: null, forSale: true, forRent: true }, { default_commission_sale: "2%", default_commission_rent: "" }))
      .toBe("Se folosește comisionul implicit al agenției: 2% la vânzare. Agenția nu are comision implicit la închiriere");
    expect(commissionFallbackHint({ commission: null, forSale: true, forRent: true }, {})).toBe("Agenția nu are comision implicit");
  });

  it("anunț cu comision completat: nu apare niciun text", () => {
    expect(html({ commission: "3%", forSale: true, forRent: true, agency })).toBe("");
    expect(html({ commission: "0", forSale: true, forRent: false, agency })).toBe("");
  });
});
