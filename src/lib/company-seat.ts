/**
 * TV3: sediul social complet al firmei, într-o singură formă, compus din ce răspunde ANAF: stradă, număr, detalii,
 * localitate (sat cu comună sau sector), județ și cod poștal — „Str. Tineretului, nr. 35BIS, camera 1, sat Dudu,
 * com. Chiajna, jud. Ilfov”; la București „București, Sector 1, Str. …”. Modul pur. Migrarea `0454` are aceeași
 * regulă în SQL (pentru răspunsurile păstrate), iar un test le compară.
 */
import { localityParts, titleCasePlace } from "@/lib/locality-name";

export type SeatInput = { address?: string | null; city?: string | null; county?: string | null; postalCode?: string | null };
export type SeatValues = { seat: string; city: string | null; county: string | null };

const comma = (text: string) =>
  text.replace(/[\u015E\u015F\u0162\u0163]/g, (letter) => ({ "\u015E": "\u0218", "\u015F": "\u0219", "\u0162": "\u021A", "\u0163": "\u021B" })[letter] ?? letter);
const fold = (text: string) => comma(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const tidy = (value: string | null | undefined) => comma(String(value ?? "")).replace(/\s+/g, " ").trim();

const COUNTY_PART = /^(jud\.?|jude[tț]ul)\s+/i;
const LOCALITY_PART = /^(mun\.?|municipiul|or[sș]\.?|ora[sș](ul)?|com\.?|comuna|sat(ul)?|loc\.?|localitatea)\s+/i;
const SECTOR_PART = /^sector(ul)?\s*(\d)$/i;
const BUCHAREST_PART = /^(municipiul\s+)?bucure\S*$/i;

/** Cuvintele adresei care se scriu cu literă mică: „camera 1”, „bl. A1, sc. B, ap. 12”. */
export const SEAT_SMALL_WORDS = [
  "nr", "bl", "bloc", "sc", "scara", "et", "etaj", "ap", "apartament", "apartamentul", "camera", "cam", "compartiment", "compartimentul",
  "birou", "biroul", "corp", "corpul", "parter", "mansarda", "mansardă", "demisol", "subsol", "lot", "lotul", "parcela", "tarla",
  "spatiu", "spațiu", "spatiul", "spațiul", "modul", "modulul", "hala", "cladire", "clădire", "cladirea", "clădirea",
  "incapere", "încăpere", "incaperea", "încăperea", "tronson", "tronsonul",
] as const;
/** Prescurtările care primesc punct și spațiu chiar când vin lipite de valoare. */
export const SEAT_SHORT_WORDS = ["nr", "bl", "sc", "et", "ap"] as const;
const SMALL = new Set<string>(SEAT_SMALL_WORDS);
const LINK = new Set(["de", "din", "la", "cu", "pe", "sub", "lui"]);

/** Un cuvânt al adresei: cele scrise numai cu majuscule primesc forma obișnuită; restul rămân cum au venit. */
function seatWord(token: string, first: boolean): string {
  const found = /^([^\s\d.,/()]+)(\.?)$/.exec(token);
  if (!found) return token;
  const word = found[1] ?? "";
  const dot = found[2] ?? "";
  const lower = word.toLowerCase();
  if (SMALL.has(lower)) return lower + dot;
  if (word !== word.toUpperCase() || word === lower) return token;
  if (!first && LINK.has(lower)) return lower + dot;
  return [...word].length >= 3 ? titleCasePlace(word) + dot : token;
}

function seatPart(part: string): string {
  let text = part;
  // „NR.68/A”, „BL.A1”, „ap 12”: prescurtarea cu literă mică, punct și spațiu.
  for (const short of SEAT_SHORT_WORDS) text = text.replace(new RegExp(`(^|[\\s.,])${short}(\\.\\s*|\\s+)(?=\\S)`, "gi"), `$1${short}. `);
  return text
    .split(" ")
    .map((token, index) => seatWord(token, index === 0))
    .join(" ");
}

/** Sediul complet și localitatea și județul lui; `null` când nu există nici stradă, nici localitate. */
export function composeSeat(input: SeatInput | null | undefined): SeatValues | null {
  const street: string[] = [];
  let sector: string | null = null;
  let bucharest = false;
  let textCity: string | null = null;
  let textCounty: string | null = null;
  for (const raw of tidy(input?.address).split(",")) {
    const part = raw.trim();
    if (!part) continue;
    const sectorFound = SECTOR_PART.exec(part);
    if (sectorFound) { sector ??= sectorFound[2] ?? null; bucharest = true; }
    else if (BUCHAREST_PART.test(part)) bucharest = true;
    else if (COUNTY_PART.test(part)) textCounty ??= part.replace(COUNTY_PART, "").trim();
    else if (LOCALITY_PART.test(part)) textCity ??= part;
    else street.push(seatPart(part));
  }
  const city = tidy(input?.city) || textCity || "";
  const countyRaw = (tidy(input?.county) || textCounty || "").replace(COUNTY_PART, "").trim();
  const postal = /^\d{6}$/.test(String(input?.postalCode ?? "").trim()) ? `cod poștal ${String(input?.postalCode).trim()}` : null;
  if (bucharest || fold(city).includes("bucure") || fold(countyRaw).includes("bucure") || /^sector(ul)?\s*\d/i.test(city)) {
    if (street.length === 0) return null;
    const seat = ["București", sector ? `Sector ${sector}` : null, ...street, postal].filter(Boolean).join(", ");
    return { seat, city: "București", county: "București" };
  }
  const { village, commune, name } = localityParts(city);
  const place = village && commune ? `sat ${village}, com. ${commune}` : name;
  const storedCity = village && commune ? `${village}, com. ${commune}` : name;
  const county = countyRaw ? titleCasePlace(countyRaw) : null;
  if (street.length === 0 && !place) return null;
  const seat = [...street, place, county ? `jud. ${county}` : null, postal].filter(Boolean).join(", ");
  return { seat, city: storedCity, county };
}

const NOISE = new Set(["sat", "satul", "com", "comuna", "jud", "judetul", "mun", "municipiul", "oras", "orasul", "ors", "loc", "localitatea", "cod", "postal", "nr"]);
const seatWords = (seat: string) => [...new Set(fold(seat).split(/[^\p{L}\p{N}]+/u).filter((word) => word && !NOISE.has(word)))].sort().join(" ");

/** Același sediu scris în două forme („STR. X NR.5, SAT A COM. B” și „Str. X, nr. 5, sat A, com. B”). */
export function sameSeat(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = seatWords(a ?? "");
  return left !== "" && left === seatWords(b ?? "");
}
