// Potrivirea geografică a cererilor CRM pentru ACP; independentă de colectarea socială.
import { geographyKey } from "../../private-listing-geography";
import { placeCityKey, placeMatches, type PlaceChoice } from "../../search-places";
import { detectResidentialComplex } from "../complexes";
import { zoneRelation } from "../../bucharest-zones";

/** Tipul cererii, comparat tolerant cu tipul proprietății din CRM. */
export function propertyTypeKey(v?: string | null): string {
  const k = geographyKey(v);
  if (!k) return "";
  if (/(apart|garson|studio)/.test(k)) return "apartament";
  if (/(casa|vila|house|duplex)/.test(k)) return "casa";
  if (/(teren|land)/.test(k)) return "teren";
  if (/(birou|office)/.test(k)) return "birou";
  if (/(comerc|spatiu|retail|hala|depozit)/.test(k)) return "comercial";
  return k;
}

export type RequestForMatch = {
  transaction_type: string | null; property_type: string | null; rooms: number | null;
  budget_min: number | null; budget_max: number | null; currency: string | null;
  county: string | null; city: string | null; zones: string[];
};
export type PropertyForMatch = {
  transaction_kind: "sale" | "rent"; property_type: string | null; rooms: number | null;
  price: number | null; currency: string | null; county: string | null; city: string | null; district: string | null;
  title?: string | null; address?: string | null;
};
/** Zonele cererii ca alegeri „Localități și zone” (aceeași regulă ca filtrele). */
export function requestPlaceChoices(r: Pick<RequestForMatch, "county" | "city" | "zones">): PlaceChoice[] {
  // Aceeași cheie de localitate ca `placeMatches` („Sector 6” → București), altfel sectoarele nu se potrivesc niciodată.
  const county = geographyKey(r.county), city = placeCityKey(r.city);
  const sector = geographyKey(r.city).match(/^sector [1-6]$/)?.[0];
  if (r.zones.length && city) return r.zones.map((z) => ({ kind: "zone", county, city, zone: geographyKey(z) }));
  // Doar sectorul, fără zone: rămâne limitat la acel sector.
  if (sector) return [{ kind: "zone", county, city, zone: sector }];
  if (city) return [{ kind: "city", county, city, zone: "" }];
  if (county) return [{ kind: "county", county, city: "", zone: "" }];
  return [];
}

type PlaceResult = { rel: "strict" | "near"; reason: string } | null;

/** Zona cererii vs proprietate: localitate/zonă exactă, subzonă↔cartier, ansamblu (ACP) sau vecinătate. */
export function requestPlaceRelation(r: Pick<RequestForMatch, "county" | "city" | "zones">, p: PropertyForMatch): PlaceResult {
  const choices = requestPlaceChoices(r);
  const complex = detectResidentialComplex(p.title, p.address, p.district);
  // Ansamblul are propria localitate (ex. Militari Residence → Chiajna), indiferent de fișă.
  const loc = complex
    ? { county: complex.county, city: complex.city, district: complex.label }
    : { county: p.county, city: p.city, district: p.district, zone: geographyKey(p.city).match(/^sector [1-6]$/)?.[0] ?? null };
  if (placeMatches(loc, choices)) return { rel: "strict", reason: complex ? `${complex.label} (${complex.city})` : "zonă" };
  const reqBuc = geographyKey(r.city).includes("bucuresti") || geographyKey(r.county).includes("bucuresti");
  const propZone = complex ? complex.label : p.district;
  const propBuc = complex ? true : geographyKey(p.city).includes("bucuresti") || geographyKey(p.county).includes("bucuresti");
  if (!reqBuc || !propBuc || !r.zones.length) return null;
  let near: PlaceResult = null;
  for (const z of r.zones) {
    const rel = zoneRelation(z, propZone);
    if (rel === "same") return { rel: "strict", reason: `zonă înrudită: ${z} ↔ ${propZone}` };
    if (rel === "neighbor" && !near) near = { rel: "near", reason: `${propZone} e zonă vecină cu ${z}` };
  }
  return near;
}

