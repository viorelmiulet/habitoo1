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

const REQUEST_KIND_WORDS: Record<string, string> = { buy: "Cumpărare", rent: "Închiriere", invest: "Investiție" };
const PROPERTY_TYPE_WORDS: Record<string, string> = {
  apartment: "apartament",
  studio: "garsonieră",
  house: "casă",
  land: "teren",
  commercial: "spațiu comercial",
  office: "birou",
  industrial: "spațiu industrial",
};

/** Titlul unei cereri fără titlu scris de agent: „Cumpărare apartament, Titan”. */
export function requestTitle(input: { title?: string | undefined; kind: string; propertyType?: string | null | undefined; areas?: string[] | undefined; cities?: string[] | undefined }): string {
  const typed = input.title?.trim();
  if (typed) return typed;
  const what = [REQUEST_KIND_WORDS[input.kind] ?? "Cerere", input.propertyType ? PROPERTY_TYPE_WORDS[input.propertyType] : null].filter(Boolean).join(" ");
  const where = input.areas?.[0]?.trim() || input.cities?.[0]?.trim();
  return where ? `${what}, ${where}` : what;
}

/** Acordul se poate bifa doar împreună cu modul în care a fost dat (aceeași regulă ca în CRM). */
export function consentProblem(input: { consent?: boolean | undefined; consentMethod?: string | undefined }): string | null {
  return input.consent === true && !input.consentMethod ? "Alege modul în care clientul și-a dat acordul." : null;
}

/** Liste scrise de agent: fără goluri și fără dubluri, în ordinea scrisă. */
export function cleanList(values: string[] | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values ?? []) {
    const value = raw.trim();
    const key = value.toLocaleLowerCase("ro");
    if (!value || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}
