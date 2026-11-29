/**
 * Terenuri: tipul terenului, frontul stradal și amenajarea străzii sunt
 * obligatorii la salvarea din formular. Aceeași regulă este aplicată în baza
 * de date de triggerul `properties_land_required` (doar pentru scrierile
 * directe ale utilizatorului: importurile și clonarea nu sunt blocate).
 */
import { landTypeOptions, streetSurfaceOptions } from "./property-taxonomy";

export type LandRequiredField = "destination" | "street_frontage" | "street_arrangement";
export type LandRequiredErrors = Partial<Record<LandRequiredField, string>>;

export const LAND_REQUIRED_MESSAGES: Record<LandRequiredField, string> = {
  destination: "Alege tipul terenului.",
  street_frontage: "Completează frontul stradal, în metri.",
  street_arrangement: "Alege amenajarea străzii.",
};

const SURFACES: readonly string[] = streetSurfaceOptions.map((o) => o.value);

/** Amenajarea carosabilului aleasă (prima valoare recunoscută din listă). */
export function streetSurfaceOf(value: unknown): string | null {
  if (!Array.isArray(value)) return null;
  return value.find((v): v is string => typeof v === "string" && SURFACES.includes(v)) ?? null;
}

/** Înlocuiește amenajarea carosabilului, păstrând restul bifelor (iluminat, transport). */
export function withStreetSurface(value: unknown, surface: string | null): string[] {
  const rest = Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && !SURFACES.includes(v)) : [];
  return surface && SURFACES.includes(surface) ? [surface, ...rest] : rest;
}

/** Erorile pe câmp; obiect gol pentru alte tipuri de proprietate sau teren complet. */
export function landRequiredErrors(values: Record<string, unknown>): LandRequiredErrors {
  if (values["property_type"] !== "land") return {};
  const errors: LandRequiredErrors = {};
  const type = values["destination"];
  if (typeof type !== "string" || !(landTypeOptions as readonly string[]).includes(type)) errors.destination = LAND_REQUIRED_MESSAGES.destination;
  const frontage = values["street_frontage"];
  if (typeof frontage !== "number" || !Number.isFinite(frontage) || frontage < 0) errors.street_frontage = LAND_REQUIRED_MESSAGES.street_frontage;
  if (!streetSurfaceOf(values["street_arrangement"])) errors.street_arrangement = LAND_REQUIRED_MESSAGES.street_arrangement;
  return errors;
}

/** Mesajul afișat la salvare; null când nu lipsește nimic. */
export function landRequiredMessage(errors: LandRequiredErrors): string | null {
  const list = Object.values(errors);
  return list.length ? `Terenul nu poate fi salvat. ${list.join(" ")}` : null;
}
