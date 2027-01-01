/**
 * RZ1: IBAN românesc — normalizare, validare și afișare. Modul pur, folosit de formular și de teste;
 * aceeași regulă este verificată și în baza de date (`iban_ro_valid`).
 */
export const IBAN_INVALID_MESSAGE = "IBAN-ul nu este valid. Verifică cifrele.";

/** Fără spații (de orice fel) și cu majuscule. */
export function normalizeIban(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, "").toUpperCase();
}

/** Restul împărțirii la 97 al IBAN-ului rearanjat (primele patru caractere mutate la sfârșit, literele ca numere). */
function mod97(iban: string): number {
  const moved = iban.slice(4) + iban.slice(0, 4);
  let rest = 0;
  for (const ch of moved) {
    const code = ch.charCodeAt(0);
    rest = code >= 48 && code <= 57 ? (rest * 10 + (code - 48)) % 97 : (rest * 100 + (code - 55)) % 97;
  }
  return rest;
}

/** IBAN românesc: „RO”, 24 de caractere, codul băncii din patru litere și cifra de control mod 97. */
export function isValidRomanianIban(value: string | null | undefined): boolean {
  const iban = normalizeIban(value);
  return /^RO\d{2}[A-Z]{4}[A-Z0-9]{16}$/.test(iban) && mod97(iban) === 1;
}

/** `null` când se poate salva (gol sau valid); altfel mesajul pentru utilizator. */
export function ibanRefusal(value: string | null | undefined): string | null {
  const iban = normalizeIban(value);
  return iban === "" || isValidRomanianIban(iban) ? null : IBAN_INVALID_MESSAGE;
}

/** Afișare în grupe de câte patru: „RO49 AAAA 1B31 0075 9384 0000”. */
export function formatIban(value: string | null | undefined): string {
  return normalizeIban(value).replace(/(.{4})(?=.)/g, "$1 ");
}

/** Ultimele patru caractere, pentru jurnal și confirmări; niciodată IBAN-ul întreg. */
export function ibanLast4(value: string | null | undefined): string {
  return normalizeIban(value).slice(-4);
}
