/** Reguli pure ale API-ului pentru aplicația de telefon (testate fără bază de date). */
import { matchLabel, scoreMatch, type MatchScore } from "@/lib/matching";

export const MEDIA_BUCKET_NAME = "property-media";

/**
 * Anunțul are descriere: `properties.description` are text după tăierea spațiilor. Aceeași coloană și aceeași tăiere
 * ca verificarea anunțului (`listing-check/rules.ts`, unde descrierea goală e „obligatorie”) și ca cerințele portalurilor.
 */
export function hasListingDescription(description: string | null | undefined): boolean {
  return typeof description === "string" && description.trim().length > 0;
}

/** Textul de căutare ajunge într-un filtru `or(...)`: scoatem caracterele cu rol de sintaxă. */
export function searchTerm(raw: string | undefined): string {
  return (raw ?? "")
    .replace(/[,()%*\\"':]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/** Cifrele unui telefon căutat, fără prefixul de țară al României (`+40`, `0040`) și fără `0` din față; `null` când textul nu e un telefon. */
function phoneCore(term: string): string | null {
  if (!/^[+\d\s.\-/]+$/.test(term)) return null;
  const digits = term.replace(/\D/g, "");
  const core = digits.startsWith("0040") ? digits.slice(4) : digits.startsWith("40") ? digits.slice(2) : digits.startsWith("0") ? digits.slice(1) : digits;
  const kept = core.length >= 2 ? core : digits;
  return kept.length >= 2 ? kept : null;
}

/**
 * Filtrul `or(...)` al căutării de lead-uri: nume, ce caută lead-ul (`notes`) și telefon. `null` sub 2 caractere.
 * Textul trece prin `searchTerm`; `_` devine spațiu, ca să nu țină loc de „orice caracter” în `ilike`.
 * Un telefon se caută și după cifre: fără `+40`/`0040`/`0` din față, iar un număr întreg (9 cifre sau mai multe)
 * și cu orice despărțitori între cifrele din bază.
 */
export function leadSearchFilter(raw: string | undefined): string | null {
  const term = searchTerm(raw).replace(/_/g, " ").replace(/\s+/g, " ").trim();
  if (term.length < 2) return null;
  const like = `%${term}%`;
  const clauses = [`name.ilike.${like}`, `notes.ilike.${like}`, `phone.ilike.${like}`];
  const core = phoneCore(term);
  if (core) clauses.push(`phone.ilike.%${core.length >= 9 ? core.split("").join("%") : core}%`);
  return clauses.join(",");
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

// —— Matching: aceleași reguli ca pe pagina Matching din CRM ——

export const MATCH_MIN_SCORE = 60;
export const MATCH_LIMIT = 50;

type ScoreRequest = Parameters<typeof scoreMatch>[0] & { id: string; assigned_to: string | null };
type ScoreProperty = Parameters<typeof scoreMatch>[1] & { id: string; assigned_to: string | null };

export type RankedMatch<R, P> = { request: R; property: P; match: MatchScore; label: string; saved: boolean };

/**
 * Perechile cerere–proprietate cu scor cel puțin `minScore`, cele mai bune primele.
 * `mineUserId`: doar perechile în care cererea sau proprietatea e a agentului.
 * `savedPairs`: chei `proprietate:cerere` pentru care există deja un lead.
 */
export function rankMatches<R extends ScoreRequest, P extends ScoreProperty>(
  requests: R[],
  properties: P[],
  options: { minScore?: number | undefined; requestId?: string | undefined; propertyId?: string | undefined; mineUserId?: string | null | undefined; savedPairs?: Set<string> | undefined; limit?: number | undefined } = {},
): RankedMatch<R, P>[] {
  const minScore = options.minScore ?? MATCH_MIN_SCORE;
  const rows: RankedMatch<R, P>[] = [];
  for (const request of requests) {
    if (options.requestId && request.id !== options.requestId) continue;
    for (const property of properties) {
      if (options.propertyId && property.id !== options.propertyId) continue;
      if (options.mineUserId && request.assigned_to !== options.mineUserId && property.assigned_to !== options.mineUserId) continue;
      const match = scoreMatch(request, property);
      if (match.score < minScore) continue;
      rows.push({ request, property, match, label: matchLabel(match.score), saved: options.savedPairs?.has(`${property.id}:${request.id}`) ?? false });
    }
  }
  return rows.sort((a, b) => b.match.score - a.match.score).slice(0, options.limit ?? MATCH_LIMIT);
}

// —— Activități ——
/** Sfârșitul unei activități: începutul plus durata, ca în CRM. */
export function activityEnd(startsAt: string, durationMinutes: number): string {
  return new Date(new Date(startsAt).getTime() + durationMinutes * 60_000).toISOString();
}
