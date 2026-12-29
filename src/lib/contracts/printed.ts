/**
 * CR2: valorile tipărite în contracte, într-un singur loc — data și ora pe ora României, sediul agenției, adresa
 * imobilului, comisionul, sumele și literele ș/ț. Modul pur, folosit de server, de fereastra „Document nou” și de PDF.
 */

import { displayLocality, localityNames, localityParts } from "@/lib/locality-name";

const BUCHAREST = "Europe/Bucharest";
const clockFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: BUCHAREST, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
});
function romaniaParts(date: Date) {
  const found: Record<string, string> = {};
  for (const part of clockFormat.formatToParts(date)) if (part.type !== "literal") found[part.type] = part.value;
  return { day: found["day"] ?? "", month: found["month"] ?? "", year: found["year"] ?? "", hour: found["hour"] ?? "", minute: found["minute"] ?? "", second: found["second"] ?? "" };
}

/** „16.01.2027”, ziua de pe ora României (vara și iarna), oriunde ar rula codul. */
export function roDate(date: Date = new Date()): string {
  const { day, month, year } = romaniaParts(date);
  return `${day}.${month}.${year}`;
}

/** „16.01.2027, 00:30:00”, pe ora României. */
export function roDateTime(date: Date = new Date()): string {
  const { hour, minute, second } = romaniaParts(date);
  return `${roDate(date)}, ${hour}:${minute}:${second}`;
}

/** ş/ţ cu sedilă devin ș/ț cu virgulă. Numai pentru text românesc: în turcă „ş” este litera corectă. */
export function commaDiacritics(text: string): string {
  return text.replace(/[\u015E\u015F\u0162\u0163]/g, (letter) => ({ "\u015E": "\u0218", "\u015F": "\u0219", "\u0162": "\u021A", "\u0163": "\u021B" })[letter] ?? letter);
}

/** Aceeași corectură pe toate textele unei valori (obiecte și liste); restul rămâne neatins. */
export function commaDiacriticsDeep<T>(value: T): T {
  if (typeof value === "string") return commaDiacritics(value) as T;
  if (Array.isArray(value)) return value.map((item) => commaDiacriticsDeep(item)) as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, commaDiacriticsDeep(item)])) as T;
  }
  return value;
}

const fold = (text: string) => commaDiacritics(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const filled = (value: string | null | undefined): value is string => typeof value === "string" && value.trim() !== "";
const PLACE_PREFIX = /^(mun\.?|municipiul|or[sș]\.?|ora[sș](ul)?|com\.?|comuna|sat(ul)?|loc\.?|localitatea|jud\.?|jude[tț]ul)\s+/i;
/** Bucățile adresei, fără „Mun.”, „Sat”, „Jud.” în față, pentru a vedea dacă localitatea sau județul apar deja. */
const places = (address: string) => address.split(",").map((part) => fold(part.trim().replace(PLACE_PREFIX, "").trim()));
const isBucharest = (value: string | null | undefined) => filled(value) && /bucure/.test(fold(value));

export type SeatSource = {
  registered_seat?: string | null; registered_address?: string | null; material_address?: string | null; city?: string | null; county?: string | null;
};

/**
 * „Cu sediul în”: sediul social, apoi localitatea și județul, fără repetări. La București localitatea stă în față
 * („București, Sector 3, Str. …”). Adresa biroului se folosește numai când sediul social lipsește.
 * TV3: sediul complet salvat de la ANAF (`registered_seat`) se tipărește exact cum este, fără orașul biroului.
 */
export function agencySeat(org: SeatSource | null | undefined): string | null {
  return filled(org?.registered_seat) ? org.registered_seat.trim() : legacyAgencySeat(org);
}

/** Sediul social arătat în ecrane: cel complet de la ANAF; până la prima verificare, valoarea veche. Fără adresa biroului. */
export function shownSeat(org: SeatSource | null | undefined): string | null {
  if (filled(org?.registered_seat)) return org.registered_seat.trim();
  return filled(org?.registered_address) ? legacyAgencySeat({ ...org, material_address: null }) : null;
}

/**
 * Forma dinaintea TV3, compusă din strada sediului și orașul și județul agenției: pentru agențiile fără sediu complet
 * încă și pentru contractele trimise înainte, care rămân cum au fost tipărite.
 */
export function legacyAgencySeat(org: SeatSource | null | undefined): string | null {
  const address = (filled(org?.registered_address) ? org.registered_address : filled(org?.material_address) ? org.material_address : "").trim();
  if (!address) return null;
  const city = filled(org?.city) ? org.city.trim() : "";
  const county = filled(org?.county) ? org.county.trim() : "";
  if (isBucharest(city) || isBucharest(county)) return /bucure/.test(fold(address)) ? address : `București, ${address}`;
  const parts = places(address);
  // CR5: satul și comuna se tipăresc o singură dată; o valoare veche „X Com. Y” este citită ca „X, com. Y”.
  const named = new Set([...parts, ...address.split(",").flatMap((part) => localityNames(part.trim()))]);
  const { village, commune } = localityParts(displayLocality(city));
  const place = village && commune
    ? [named.has(fold(village)) ? null : village, named.has(fold(commune)) ? null : `com. ${commune}`].filter(Boolean).join(", ")
    : !city || named.has(fold(city)) ? "" : (displayLocality(city) ?? city);
  const hasCounty = !county || address.split(",").some((part) => /^\s*jud/i.test(part) && fold(part.trim().replace(PLACE_PREFIX, "")) === fold(county));
  return [address, place || null, hasCounty ? null : `jud. ${county}`].filter(Boolean).join(", ");
}

/** Adresa imobilului cu localitatea și județul, fără repetări. */
export function fullPropertyAddress(property: { address?: string | null; city?: string | null; county?: string | null } | null | undefined): string {
  const address = filled(property?.address) ? property.address.trim() : "";
  const parts = address ? places(address) : [];
  const extra = [property?.city, property?.county].filter(filled).map((value) => value.trim()).filter((value) => !parts.includes(fold(value.replace(PLACE_PREFIX, ""))));
  return [address, ...new Set(extra)].filter(Boolean).join(", ");
}

/**
 * Comisionul așa cum se tipărește: „3”, „3%”, „3 %” → „3%”; „3 % + TVA” → „3% + TVA”; sumele fixe și textele
 * rămân cum au fost scrise. Gol rămâne gol.
 */
export function printedCommission(raw: string | number | null | undefined): string {
  const value = raw === null || raw === undefined ? "" : String(raw).trim();
  if (!value) return "";
  if (/^\d+(?:[.,]\d+)?$/.test(value)) return `${value}%`;
  return value.replace(/(\d)\s+%/g, "$1%").replace(/%{2,}/g, "%");
}

/** Comisionul este o sumă sau un text fără procent, deci nu se raportează la valoarea imobilului. */
export const commissionIsSum = (printed: string) => printed.trim() !== "" && !printed.includes("%");

/** Sumele, românește: „98.765,50”, „450”. O valoare care nu este număr rămâne cum a fost scrisă. */
export function roAmount(value: number | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const raw = typeof value === "number" ? value : value.trim();
  if (raw === "") return null;
  const amount = typeof raw === "number" ? raw : /^\d+(?:[.,]\d+)?$/.test(raw) ? Number(raw.replace(",", ".")) : Number.NaN;
  if (!Number.isFinite(amount)) return String(value);
  const fixed = Number.isInteger(amount) ? String(Math.abs(amount)) : Math.abs(amount).toFixed(2);
  const [whole = "0", cents] = fixed.split(".");
  return `${amount < 0 ? "-" : ""}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}${cents ? `,${cents}` : ""}`;
}
