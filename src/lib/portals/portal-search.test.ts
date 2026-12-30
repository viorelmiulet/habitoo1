import { describe, expect, it } from "vitest";
import { matchesPortalSearch, searchKey } from "./portal-search";

describe("căutarea de portaluri de pe /integrari", () => {
  it("găsește la fel cu și fără diacritice, majuscule sau puncte", () => {
    for (const query of ["primulanunț", "primulanunt", "PrimulAnunt", "primul anunt", "PRIMULANUNȚ.RO", "anunț", "anunt"]) {
      expect(matchesPortalSearch("PrimulAnunț.ro", query), query).toBe(true);
    }
    expect(matchesPortalSearch("Imobiliare.ro", "imobiliare ro")).toBe(true);
    expect(matchesPortalSearch("Storia.ro + OLX.ro", "olx")).toBe(true);
    expect(matchesPortalSearch("Bazarul de Case", "bazaruldecase")).toBe(true);
  });

  it("căutarea goală arată tot, iar un nume străin nu se potrivește", () => {
    expect(matchesPortalSearch("Storia.ro", "")).toBe(true);
    expect(matchesPortalSearch("Storia.ro", "   ")).toBe(true);
    expect(matchesPortalSearch("Storia.ro", "zup")).toBe(false);
    expect(searchKey("Șă-ți")).toBe("sati");
  });
});
