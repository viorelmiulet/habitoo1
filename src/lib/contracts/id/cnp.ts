/**
 * CNP — modul pur: cifra de control, decodarea sexului, a secolului și a datei
 * nașterii, plus verificarea consistenței cu MRZ-ul. Fără I/O, fără stocare.
 */

const WEIGHTS = [2, 7, 9, 1, 4, 6, 3, 5, 8, 2, 7, 9];

export type CnpDecoded = {
  cnp: string;
  /** Null la prima cifră 9, care nu arată sexul. */
  sex: "M" | "F" | null;
  /** Data nașterii, numai când prima cifră arată secolul (1–6). Altfel null: secolul nu se ghicește. */
  birthDate: string | null; // ISO yyyy-mm-dd
  /** Ultimele două cifre ale anului, luna și ziua: yy-mm-dd. */
  birthSuffix: string;
  /** Secolele în care data din CNP există în calendar și pe care prima cifră le permite. */
  centuries: number[];
  checkDigitOk: boolean;
  reason: string | null;
};

export type CnpResult = { ok: true; value: CnpDecoded } | { ok: false; reason: string };

export function cnpCheckDigit(cnp: string): number | null {
  if (!/^[0-9]{12,13}$/.test(cnp)) return null;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(cnp[i]) * (WEIGHTS[i] as number);
  }
  const rest = sum % 11;
  return rest === 10 ? 1 : rest;
}

/**
 * Secolele permise de prima cifră. 1–6 arată secolul; 7 și 8 (străini
 * rezidenți) nu îl arată, deci rămân 1900 și 2000; 9 nu arată nici secolul,
 * nici sexul.
 */
function centuriesFor(first: number): number[] | null {
  if (first === 1 || first === 2) return [1900];
  if (first === 3 || first === 4) return [1800];
  if (first === 5 || first === 6) return [2000];
  if (first === 7 || first === 8) return [1900, 2000];
  if (first === 9) return [1800, 1900, 2000];
  return null;
}

function existsInCalendar(year: number, mm: number, dd: number): boolean {
  if (mm < 1 || mm > 12 || dd < 1) return false;
  const date = new Date(Date.UTC(year, mm - 1, dd));
  return date.getUTCFullYear() === year && date.getUTCMonth() === mm - 1 && date.getUTCDate() === dd;
}

export function decodeCnp(raw: string): CnpResult {
  const cnp = raw.replace(/\s|</g, "");
  if (!/^[0-9]{13}$/.test(cnp)) return { ok: false, reason: "cnp_format" };
  const first = Number(cnp[0]);
  const allowed = centuriesFor(first);
  if (allowed === null) return { ok: false, reason: "cnp_unsupported_prefix" };

  const yy = Number(cnp.slice(1, 3));
  const mm = Number(cnp.slice(3, 5));
  const dd = Number(cnp.slice(5, 7));
  const centuries = allowed.filter((century) => existsInCalendar(century + yy, mm, dd));
  if (centuries.length === 0) return { ok: false, reason: "cnp_birth_date_invalid" };

  const expected = cnpCheckDigit(cnp);
  const checkDigitOk = expected !== null && expected === Number(cnp[12]);
  const birthSuffix = `${cnp.slice(1, 3)}-${cnp.slice(3, 5)}-${cnp.slice(5, 7)}`;
  const known = first <= 6 ? centuries[0] : undefined;

  return {
    ok: true,
    value: {
      cnp,
      sex: first === 9 ? null : first % 2 === 1 ? "M" : "F",
      birthDate: known === undefined ? null : `${known + yy}-${birthSuffix.slice(3)}`,
      birthSuffix,
      centuries,
      checkDigitOk,
      reason: checkDigitOk ? null : "cnp_check_digit",
    },
  };
}

/**
 * Regula unică de potrivire CNP ↔ act. Fără dată sau sex în act nu există
 * nepotrivire. La 7 și 8 data din act trebuie să cadă în 1900 sau 2000; la 9
 * se compară doar ultimele două cifre ale anului, luna și ziua.
 */
export function cnpMismatches(
  decoded: CnpDecoded,
  doc: { birthDateIso: string | null; sex: string | null },
): { birthDate: boolean; sex: boolean } {
  let birthDate = false;
  if (doc.birthDateIso) {
    const first = Number(decoded.cnp[0]);
    const century = Math.floor(Number(doc.birthDateIso.slice(0, 4)) / 100) * 100;
    const sameSuffix = doc.birthDateIso.slice(2) === decoded.birthSuffix;
    birthDate = !sameSuffix || (first !== 9 && !decoded.centuries.includes(century));
  }
  const sex = (doc.sex === "M" || doc.sex === "F") && decoded.sex !== null && decoded.sex !== doc.sex;
  return { birthDate, sex };
}

export type CnpConsistency = { ok: true } | { ok: false; reason: string };

/** Consistența CNP ↔ MRZ: orice nepotrivire este eșec cu motiv numit. */
export function checkCnpAgainstMrz(
  decoded: CnpDecoded,
  mrz: { birthDateIso: string | null; sex: "M" | "F" | "X" },
): CnpConsistency {
  const mismatch = cnpMismatches(decoded, mrz);
  if (mismatch.birthDate) return { ok: false, reason: "cnp_mrz_birth_date_mismatch" };
  if (mismatch.sex) return { ok: false, reason: "cnp_mrz_sex_mismatch" };
  return { ok: true };
}
