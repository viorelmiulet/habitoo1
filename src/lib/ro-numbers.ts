/** Numere în texte românești: punct la mii și „de” după numerele care îl cer. */

/** „1.200”, „39.086”; zecimalele rămân cum sunt. */
export function thousands(n: number): string {
  const [whole = "0", fraction] = String(n).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return fraction ? `${grouped},${fraction}` : grouped;
}

/** „de” se pune când ultimele două cifre sunt 00 sau 20–99 (20, 100, 120), nu la 0, 1–19 sau 101–119. */
export function needsDe(n: number): boolean {
  const tail = Math.abs(n) % 100;
  return n !== 0 && (tail === 0 || tail >= 20);
}

/** „1 potrivire”, „2 potriviri”, „20 de potriviri”, „1.200 de oferte”. */
export function countPhrase(n: number, singular: string, plural: string): string {
  if (n === 1) return `1 ${singular}`;
  return `${thousands(n)}${needsDe(n) ? " de" : ""} ${plural}`;
}
