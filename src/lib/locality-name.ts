/**
 * CR5: numele localității, într-un singur loc — cum vine de la ANAF („SAT DUDU COM. CHIAJNA”), cum se salvează
 * („Dudu, com. Chiajna”) și cum se citește o valoare veche salvată greșit („Dudu Com. Chiajna”). Modul pur, fără
 * importuri: îl folosesc căutarea la ANAF, sediul tipărit în contracte și ecranele care arată localitatea agenției.
 */

/** Cuvintele de legătură se scriu cu literă mică în interiorul numelui („Roșiori de Vede”, „Baia-de-Fier”). */
const LINK_WORDS = new Set(["de", "din", "la", "cu", "pe", "sub", "lui"]);

/** „ROŞIORI DE VEDE” → „Roşiori de Vede”; fiecare parte a unui nume cu cratimă primește majusculă. */
export function titleCasePlace(text: string): string {
  let first = true;
  return text.toLowerCase().replace(/\p{L}+/gu, (word) => {
    const small = !first && LINK_WORDS.has(word);
    first = false;
    return small ? word : word.charAt(0).toUpperCase() + word.slice(1);
  });
}

const comma = (text: string) =>
  text.replace(/[\u015E\u015F\u0162\u0163]/g, (letter) => ({ "\u015E": "\u0218", "\u015F": "\u0219", "\u0162": "\u021A", "\u0163": "\u021B" })[letter] ?? letter);
const fold = (text: string) => comma(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

const UNIT_PREFIX = /^(MUN\.?|MUNICIPIUL|ORŞ\.?|ORȘ\.?|ORS\.?|ORAŞ(UL)?|ORAȘ(UL)?|ORAS(UL)?|COM\.?|COMUNA|SAT)\s+/i;
/** „<sat> Com. <comună>”, cu sau fără virgulă înaintea comunei. */
const VILLAGE_IN_COMMUNE = /^(.+?)[\s,]+(?:COM\.?|COMUNA)\s+(.+)$/i;

export type LocalityParts = { village: string | null; commune: string | null; name: string | null };

/** Satul și comuna, când localitatea le are pe amândouă; altfel numele simplu. */
export function localityParts(raw: string | null | undefined): LocalityParts {
  const value = (raw ?? "").trim().replace(/\s+/g, " ");
  if (!value) return { village: null, commune: null, name: null };
  const both = VILLAGE_IN_COMMUNE.exec(value);
  if (both) {
    const village = titleCasePlace((both[1] ?? "").replace(UNIT_PREFIX, "").trim());
    const commune = titleCasePlace((both[2] ?? "").trim());
    if (village && commune && fold(village) !== fold(commune)) return { village, commune, name: null };
    return { village: null, commune: null, name: commune || village || null };
  }
  const name = value.replace(UNIT_PREFIX, "").trim();
  return { village: null, commune: null, name: name ? titleCasePlace(name) : null };
}

/**
 * „MUN. CLUJ-NAPOCA” → „Cluj-Napoca”; „SECTOR 1 …” → „București”; „SAT DUDU COM. CHIAJNA” → „Dudu, com. Chiajna”;
 * „FLOREŞTI COM. FLOREŞTI” → „Floreşti”.
 */
export function cleanLocality(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  if (/^SECTOR(UL)?\s*\d/i.test(value.replace(UNIT_PREFIX, "").trim())) return "București";
  const { village, commune, name } = localityParts(value);
  return village && commune ? `${village}, com. ${commune}` : name;
}

/**
 * Localitatea așa cum se arată și se tipărește. O valoare veche de forma „X Com. Y” este citită corect
 * („X, com. Y”, sau un singur nume când sunt la fel); orice altă valoare rămâne cum a fost scrisă. Nu scrie nimic.
 */
export function displayLocality(value: string | null | undefined): string | null {
  if (typeof value !== "string" || !value.trim()) return value ?? null;
  if (!VILLAGE_IN_COMMUNE.test(value.trim())) return value;
  return comma(cleanLocality(value) ?? value);
}

/** Numele de comparat ale unei bucăți de adresă: „SAT DUDU COM. CHIAJNA” → „dudu”, „chiajna”. */
export function localityNames(part: string): string[] {
  const { village, commune, name } = localityParts(part);
  return [village, commune, name].filter((item): item is string => Boolean(item)).map(fold);
}
