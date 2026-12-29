import { describe, expect, it } from "vitest";
import { formatDate } from "@/lib/format";
import {
  cacheKeyForCui,
  companyDetailsValues,
  isFiscallyInactive,
  registrationAnafLine,
} from "./registration-request-anaf";

const VERIFIED = "2026-12-23T09:15:00Z";

describe("registrationAnafLine", () => {
  it("firmă activă", () => {
    const r = { anaf_status: "activa", anaf_inactive_since: null, anaf_verified_at: VERIFIED };
    expect(registrationAnafLine(r)).toBe(`ANAF: Activă · verificată la ${formatDate(VERIFIED)}`);
    expect(isFiscallyInactive(r)).toBe(false);
  });

  it("firmă inactivă cu dată", () => {
    const r = {
      anaf_status: "inactiva",
      anaf_inactive_since: "2026-01-15",
      anaf_verified_at: VERIFIED,
    };
    expect(registrationAnafLine(r)).toBe(
      `ANAF: Inactivă din ${formatDate("2026-01-15")} · verificată la ${formatDate(VERIFIED)}`,
    );
    expect(isFiscallyInactive(r)).toBe(true);
  });

  it("firmă inactivă fără dată", () => {
    const r = { anaf_status: "inactiva", anaf_inactive_since: null, anaf_verified_at: VERIFIED };
    expect(registrationAnafLine(r)).toBe(
      `ANAF: Inactivă · verificată la ${formatDate(VERIFIED)}`,
    );
    expect(isFiscallyInactive(r)).toBe(true);
  });

  it("cerere fără verificare: rândul nu apare", () => {
    expect(registrationAnafLine({})).toBeNull();
    const old = { anaf_status: null, anaf_inactive_since: null, anaf_verified_at: null };
    expect(registrationAnafLine(old)).toBeNull();
    expect(isFiscallyInactive(old)).toBe(false);
    expect(isFiscallyInactive({ anaf_status: "inactiva", anaf_verified_at: null })).toBe(false);
  });
});

describe("cacheKeyForCui", () => {
  it("păstrează doar cifrele", () => {
    expect(cacheKeyForCui("RO 9999999994")).toBe("9999999994");
    expect(cacheKeyForCui("9999999994")).toBe("9999999994");
    expect(cacheKeyForCui("")).toBeNull();
    expect(cacheKeyForCui(null)).toBeNull();
  });
});

describe("companyDetailsValues", () => {
  const request = {
    anaf_status: "inactiva",
    anaf_inactive_since: "2026-01-15",
    anaf_verified_at: VERIFIED,
  };
  const cache = {
    found: true,
    result: {
      cui: "9999999994",
      legalName: "FIRMA DE PROBA SRL",
      address: "Str. Exemplu, nr. 1",
      city: "Cluj-Napoca",
      county: "Cluj",
      postalCode: "400000",
      status: "inactiva",
    },
  };
  const organization = {
    registered_address: "Bd. Organizației, nr. 2",
    city: "Brașov",
    county: "Brașov",
    postal_code: "500000",
    company_status: "activa",
    company_inactive_since: null,
    company_verified_at: "2026-11-01T08:00:00Z",
  };

  it("cu organizație: rămân valorile organizației", () => {
    expect(companyDetailsValues({ organization, request, cache })).toEqual({
      registeredAddress: "Bd. Organizației, nr. 2",
      city: "Brașov",
      county: "Brașov",
      postalCode: "500000",
      companyStatus: "activa",
      companyStatusSince: null,
      companyVerifiedAt: "2026-11-01T08:00:00Z",
      vatPayer: null,
      fullSeat: "Bd. Organizației, nr. 2, Brașov, jud. Brașov",
    });
  });

  it("cu organizație fără date: nu se completează din cerere sau din căutare", () => {
    const empty = {
      registered_address: null,
      city: null,
      county: null,
      postal_code: null,
      company_status: null,
      company_inactive_since: null,
      company_verified_at: null,
    };
    const v = companyDetailsValues({ organization: empty, request, cache });
    expect(Object.values(v).every((x) => x === null)).toBe(true);
  });

  it("fără organizație, cu rând în company_lookup_cache", () => {
    expect(companyDetailsValues({ organization: null, request, cache })).toEqual({
      registeredAddress: "Str. Exemplu, nr. 1",
      // TV3: fără agenție nu există un birou; localitatea, județul și codul poștal sunt în sediul complet.
      city: null,
      county: null,
      postalCode: null,
      companyStatus: "inactiva",
      companyStatusSince: "2026-01-15",
      companyVerifiedAt: VERIFIED,
      vatPayer: null,
      fullSeat: "Str. Exemplu, nr. 1, Cluj-Napoca, jud. Cluj, cod poștal 400000",
    });
  });

  it("fără organizație și fără rând: starea din cerere, sediul gol", () => {
    expect(companyDetailsValues({ organization: null, request, cache: null })).toEqual({
      registeredAddress: null,
      city: null,
      county: null,
      postalCode: null,
      companyStatus: "inactiva",
      companyStatusSince: "2026-01-15",
      companyVerifiedAt: VERIFIED,
      vatPayer: null,
      fullSeat: null,
    });
  });

  it("rând negăsit sau fără rezultat: sediul rămâne gol", () => {
    for (const c of [
      { found: false, result: cache.result },
      { found: true, result: null },
    ]) {
      const v = companyDetailsValues({ organization: null, request, cache: c });
      expect(v.registeredAddress).toBeNull();
      expect(v.city).toBeNull();
      expect(v.companyStatus).toBe("inactiva");
    }
  });

  it("cerere veche fără organizație: totul gol", () => {
    const v = companyDetailsValues({ organization: null, request: {}, cache: null });
    expect(Object.values(v).every((x) => x === null)).toBe(true);
  });
});
