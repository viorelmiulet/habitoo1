/** Reguli pure ale API-ului pentru aplicația de telefon (testate fără bază de date). */
export const MEDIA_BUCKET_NAME = "property-media";

/** Textul de căutare ajunge într-un filtru `or(...)`: scoatem caracterele cu rol de sintaxă. */
export function searchTerm(raw: string | undefined): string {
  return (raw ?? "")
    .replace(/[,()%*\\"':]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/** Aceeași regulă ca în CRM (LV1): implicit doar lead-urile asignate apelantului și cele neasignate. */
export function ownLeadsFilter(userId: string): string {
  return `assigned_to.eq.${userId},assigned_to.is.null`;
}

/** „4 din 10”, „Parter”, sau eticheta scrisă de agent. */
export function floorLabel(label: string | null, floor: number | null, total: number | null): string | null {
  if (label?.trim()) return label.trim();
  if (floor === null || floor === undefined) return null;
  const own = floor === 0 ? "Parter" : String(floor);
  return total ? `${own} din ${total}` : own;
}
