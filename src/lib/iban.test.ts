// RZ1: IBAN românesc — normalizare, validare și afișare. Numai conturi inventate.
import { describe, expect, it } from "vitest";
import { IBAN_INVALID_MESSAGE, formatIban, ibanLast4, ibanRefusal, isValidRomanianIban, normalizeIban } from "./iban";

/** Construiește un IBAN cu cifra de control corectă, pentru date inventate. */
function withCheckDigits(country: string, rest: string): string {
  const digits = (s: string) => [...s].map((ch) => (/\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55))).join("");
  const mod = BigInt(digits(`${rest}${country}00`)) % 97n;
  return `${country}${String(98n - mod).padStart(2, "0")}${rest}`;
}
const VALID = "RO49AAAA1B31007593840000"; // exemplul public din registrul IBAN
const INVENTED = withCheckDigits("RO", "ZZZZ0000111122223333");

describe("RZ1 IBAN", () => {
  it("IBAN românesc valid", () => {
    expect(isValidRomanianIban(VALID)).toBe(true);
    expect(isValidRomanianIban(INVENTED)).toBe(true);
    expect(ibanRefusal(VALID)).toBeNull();
  });

  it("cu spații și litere mici: se normalizează și rămâne valid", () => {
    expect(normalizeIban("  ro49 aaaa 1b31\u00a00075 9384 0000\t")).toBe(VALID);
    expect(isValidRomanianIban("ro49 aaaa 1b31 0075 9384 0000")).toBe(true);
    expect(ibanRefusal(" ro49 aaaa 1b31 0075 9384 0000 ")).toBeNull();
  });

  it("greșit: o cifră schimbată, două caractere inversate, lungime sau caractere nepermise", () => {
    for (const bad of [
      "RO49AAAA1B31007593840001", // ultima cifră
      "RO49AAAA1B31007593480000", // două cifre inversate
      "RO48AAAA1B31007593840000", // cifra de control
      "RO49AAAA1B3100759384000", // 23 de caractere
      "RO49AAAA1B310075938400000", // 25 de caractere
      "RO49AAA11B31007593840000", // codul băncii cu cifră
      "RO49AAAA1B31-07593840000",
      "RO49AAAA1B31007593840OOȘ",
      "abc",
    ]) {
      expect(isValidRomanianIban(bad), bad).toBe(false);
      expect(ibanRefusal(bad), bad).toBe(IBAN_INVALID_MESSAGE);
    }
    expect(IBAN_INVALID_MESSAGE).toBe("IBAN-ul nu este valid. Verifică cifrele.");
  });

  it("gol: nu este valid ca IBAN, dar se poate salva ca lipsă", () => {
    for (const empty of ["", "   ", null, undefined]) {
      expect(isValidRomanianIban(empty)).toBe(false);
      expect(ibanRefusal(empty)).toBeNull();
      expect(normalizeIban(empty)).toBe("");
      expect(formatIban(empty)).toBe("");
    }
  });

  it("străin: refuzat chiar dacă cifra lui de control este corectă", () => {
    const foreign = [withCheckDigits("GB", "ZZZZ00000011112222"), withCheckDigits("DE", "000011112222333344"), withCheckDigits("MD", "ZZ000011112222333344")];
    for (const iban of foreign) {
      expect(isValidRomanianIban(iban), iban).toBe(false);
      expect(ibanRefusal(iban), iban).toBe(IBAN_INVALID_MESSAGE);
    }
    // Un cont străin de 24 de caractere tot nu trece.
    expect(isValidRomanianIban(withCheckDigits("MD", "ZZ000011112222333344"))).toBe(false);
  });

  it("afișare în grupe de câte patru și ultimele patru caractere", () => {
    expect(formatIban(VALID)).toBe("RO49 AAAA 1B31 0075 9384 0000");
    expect(formatIban("ro49aaaa 1b31007593840000")).toBe("RO49 AAAA 1B31 0075 9384 0000");
    expect(formatIban("RO49AA")).toBe("RO49 AA");
    expect(ibanLast4(" ro49 aaaa 1b31 0075 9384 1234")).toBe("1234");
  });
});
