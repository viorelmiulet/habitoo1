/**
 * Sectorul Bucureștiului (PI1), într-un modul fără dependențe, ca să-l poată folosi și interfața:
 * codul SIRUTA al sectorului, apoi textul localității, numai când județul este București. Niciodată din cartier sau coordonate.
 */
const SECTOR_BY_SIRUTA: Record<number, number> = { 179141: 1, 179150: 2, 179169: 3, 179178: 4, 179187: 5, 179196: 6 };
const fold = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export type SectorSource = { county?: string | null; city?: string | null; locality_siruta_code?: number | string | null };

export function isBucharestCounty(county: string | null | undefined): boolean {
  return /\bbucuresti\b/.test(fold(county ?? ""));
}

/** Bucharest sector 1–6: SIRUTA code first, then the locality text; only when the county is București. Never from district or coordinates. */
export function bucharestSector(row: SectorSource): number | null {
  if (!isBucharestCounty(row.county)) return null;
  const bySiruta = SECTOR_BY_SIRUTA[Number(row.locality_siruta_code)];
  if (bySiruta) return bySiruta;
  const m = fold(row.city ?? "").match(/\bsector(?:ul)?\s*([1-6])\b/);
  return m ? Number(m[1]) : null;
}

/** Anunț din București căruia nu i se poate determina sectorul. */
export function missingBucharestSector(row: SectorSource): boolean {
  return isBucharestCounty(row.county) && bucharestSector(row) === null;
}
