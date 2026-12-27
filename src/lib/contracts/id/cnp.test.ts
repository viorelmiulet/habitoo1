// CNP1: străinii rezidenți (prima cifră 7, 8, 9). Toate valorile sunt fictive.
import { describe, expect, it } from "vitest";
import { checkCnpAgainstMrz, cnpCheckDigit, decodeCnp } from "./cnp";
import { cnpChecks } from "./scan";

/** CNP fictiv cu cifră de control corectă: prima cifră + aallzz + un cod inventat. */
const fake = (first: number, yymmdd: string) => {
  const base = `${first}${yymmdd}40001`;
  return base + String(cnpCheckDigit(base + "0"));
};
const wrongControl = (cnp: string) => cnp.slice(0, 12) + String((Number(cnp[12]) + 1) % 10);

describe("prima cifră 7 și 8", () => {
  it.each([[7, "M"], [8, "F"]] as const)("%i, născut în 2004: fără avertisment", (first, sex) => {
    expect(cnpChecks(fake(first, "040315"), "2004-03-15", sex)).toEqual([]);
  });
  it.each([[7, "M"], [8, "F"]] as const)("%i, născut în 1985: fără avertisment", (first, sex) => {
    expect(cnpChecks(fake(first, "850315"), "1985-03-15", sex)).toEqual([]);
  });
  it("altă zi decât în act: avertisment", () => {
    expect(cnpChecks(fake(7, "040315"), "2004-03-16", "M")).toEqual(["cnp_birth_date_mismatch"]);
  });
  it("niciun secol nu se potrivește: avertisment", () => {
    expect(cnpChecks(fake(7, "040315"), "1804-03-15", "M")).toEqual(["cnp_birth_date_mismatch"]);
  });
  it.each([7, 8])("%i, născut pe 29.02.2000: fără avertisment", (first) => {
    expect(cnpChecks(fake(first, "000229"), "2000-02-29", null)).toEqual([]);
    expect(cnpChecks(fake(first, "000229"), "1900-02-29", null)).toEqual(["cnp_birth_date_mismatch"]);
  });
  it("fără dată a nașterii în act: fără avertisment și fără secol ghicit", () => {
    expect(cnpChecks(fake(7, "040315"), null, "M")).toEqual([]);
    const decoded = decodeCnp(fake(7, "040315"));
    expect(decoded.ok && decoded.value.birthDate).toBeNull();
  });
  it("sexul se verifică în continuare", () => {
    expect(cnpChecks(fake(7, "040315"), "2004-03-15", "F")).toEqual(["cnp_sex_mismatch"]);
    expect(cnpChecks(fake(8, "040315"), "2004-03-15", "M")).toEqual(["cnp_sex_mismatch"]);
  });
  it("zi care nu există în niciun secol: CNP respins", () => {
    expect(cnpChecks(fake(7, "010229"), null, null)).toEqual(["cnp_invalid"]);
  });
});

describe("prima cifră 9", () => {
  it("fără avertisment dacă data se potrivește, în orice secol și cu orice sex", () => {
    expect(cnpChecks(fake(9, "040315"), "2004-03-15", "F")).toEqual([]);
    expect(cnpChecks(fake(9, "040315"), "1904-03-15", "M")).toEqual([]);
    expect(cnpChecks(fake(9, "040315"), null, null)).toEqual([]);
  });
  it("luna, ziua sau anul diferit: avertisment", () => {
    expect(cnpChecks(fake(9, "040315"), "2004-04-15", null)).toEqual(["cnp_birth_date_mismatch"]);
    expect(cnpChecks(fake(9, "040315"), "2004-03-14", null)).toEqual(["cnp_birth_date_mismatch"]);
    expect(cnpChecks(fake(9, "040315"), "2005-03-15", null)).toEqual(["cnp_birth_date_mismatch"]);
  });
  it("lună sau zi inexistentă: CNP respins", () => {
    expect(cnpChecks(fake(9, "041315"), null, null)).toEqual(["cnp_invalid"]);
    expect(cnpChecks(fake(9, "040431"), null, null)).toEqual(["cnp_invalid"]);
  });
});

describe("prima cifră 1–6: neschimbat", () => {
  it("1 este 1900, 5 este 2000", () => {
    expect(cnpChecks(fake(1, "850315"), "1985-03-15", "M")).toEqual([]);
    expect(cnpChecks(fake(1, "850315"), "2085-03-15", "M")).toEqual(["cnp_birth_date_mismatch"]);
    expect(cnpChecks(fake(5, "040315"), "2004-03-15", "M")).toEqual([]);
    expect(cnpChecks(fake(5, "040315"), "1904-03-15", "M")).toEqual(["cnp_birth_date_mismatch"]);
    expect(cnpChecks(fake(5, "040315"), "2004-03-15", "F")).toEqual(["cnp_sex_mismatch"]);
    expect(cnpChecks(fake(1, "000229"), null, null)).toEqual(["cnp_invalid"]);
    const decoded = decodeCnp(fake(2, "850315"));
    expect(decoded.ok && [decoded.value.birthDate, decoded.value.sex]).toEqual(["1985-03-15", "F"]);
  });
});

it.each([1, 5, 7, 8, 9])("cifră de control greșită la prima cifră %i: avertisment", (first) => {
  expect(cnpChecks(wrongControl(fake(first, "040315")), "2004-03-15", null)).toEqual(["cnp_invalid"]);
});

describe("checkCnpAgainstMrz folosește aceeași regulă", () => {
  const mrz = (cnp: string, birthDateIso: string | null, sex: "M" | "F" | "X") => {
    const decoded = decodeCnp(cnp);
    if (!decoded.ok) throw new Error(decoded.reason);
    return checkCnpAgainstMrz(decoded.value, { birthDateIso, sex });
  };
  it("7 și 8 aleg secolul după data din act; 9 nu verifică sexul", () => {
    expect(mrz(fake(7, "040315"), "2004-03-15", "M")).toEqual({ ok: true });
    expect(mrz(fake(8, "850315"), "1985-03-15", "F")).toEqual({ ok: true });
    expect(mrz(fake(7, "000229"), "2000-02-29", "X")).toEqual({ ok: true });
    expect(mrz(fake(7, "040315"), null, "M")).toEqual({ ok: true });
    expect(mrz(fake(7, "040315"), "2004-03-16", "M")).toEqual({ ok: false, reason: "cnp_mrz_birth_date_mismatch" });
    expect(mrz(fake(7, "040315"), "2004-03-15", "F")).toEqual({ ok: false, reason: "cnp_mrz_sex_mismatch" });
    expect(mrz(fake(9, "040315"), "2004-03-15", "F")).toEqual({ ok: true });
    expect(mrz(fake(1, "850315"), "1985-03-15", "F")).toEqual({ ok: false, reason: "cnp_mrz_sex_mismatch" });
  });
});
