/**
 * SV2: copiile din ansambluri și originalul lor au același conținut, în ambele sensuri. Regula stă în baza de date
 * (`properties_y_copy_push`, `property_portal_texts_y_copy_push`); aici sunt doar textele și codul refuzului, sigure în browser.
 */

/** SQLSTATE-ul cu care baza de date respinge salvarea unei copii când agentul nu are drept pe original. */
export const COPY_ORIGINAL_DENIED_CODE = "HB403";

/** Textul din pagina copiei, cerut de proprietar. */
export const COPY_SHARED_CONTENT_NOTE =
  "Conținutul, starea, pozele și textele per portal sunt comune cu originalul. Ce modifici aici se salvează și în original, și în celelalte copii ale lui.";
/** Pozele sunt singura excepție: o schimbare făcută numai pe copie nu ajunge în original. */
export const COPY_PHOTOS_NOTE =
  "Excepție: pozele. O poză adăugată, ștearsă sau reordonată aici nu ajunge în original și se pierde la următoarea modificare a pozelor lui; modifică pozele în original.";

/** Motivul scris de baza de date, când eroarea este refuzul „fără drept pe original”; altfel null. */
export function copyOriginalDenied(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;
  const e = error as { code?: unknown; message?: unknown };
  return e.code === COPY_ORIGINAL_DENIED_CODE && typeof e.message === "string" && e.message.trim() ? e.message.trim() : null;
}

/** Denumirile câmpurilor arătate în previzualizarea resincronizării; un câmp necunoscut apare cu numele lui tehnic, lizibil. */
const FIELD_LABELS: Record<string, string> = {
  title: "titlu", description: "descriere", price: "preț", sale_price: "preț de vânzare", rent_price: "chirie", commission: "comision",
  property_type: "tip proprietate", commercial_location: "amplasare", category: "categorie", layout: "compartimentare", comfort: "confort",
  destination: "destinație", rooms: "camere", bedrooms: "dormitoare", kitchens: "bucătării", bathrooms: "băi", balconies: "balcoane",
  terraces: "terase", floor_label: "etaj", floor: "număr etaj", orientation: "orientare", build_year: "an construcție",
  renovation_year: "an renovare", parking_spaces: "locuri de parcare", garages: "garaje", parking: "parcare", bathroom_window: "geam la baie",
  open_kitchen: "bucătărie deschisă", pet_friendly: "animale acceptate", key_in_agency: "cheie la agenție", balcony: "balcon",
  usable_surface: "suprafață utilă", built_surface: "suprafață construită", total_usable_surface: "suprafață utilă totală",
  balcony_surface: "suprafață balcon", terrace_surface: "suprafață terasă", garden_surface: "suprafață grădină", land_surface: "suprafață teren",
  street_frontage: "front stradal", construction_stage: "stadiu construcție", building_type: "tip clădire", building_structure: "structură",
  seismic_risk: "risc seismic", energy_class: "clasă energetică", building_floors: "etaje clădire", recessed_floors: "etaje retrase",
  has_basement: "subsol", has_semi_basement: "demisol", has_ground_floor: "parter", has_attic: "mansardă", has_loft: "pod",
  flood_risk: "risc de inundație", land_classification: "încadrare teren", utilities: "utilități", heating_systems: "încălzire",
  cooling_systems: "climatizare", finish_state: "stare finisaje", insulation: "izolații", wall_finishes: "pereți", floor_finishes: "pardoseli",
  windows: "ferestre", blinds: "jaluzele", shutters: "obloane", entry_door: "ușă de intrare", interior_doors: "uși interioare",
  furnishing: "mobilare", additional_spaces: "spații suplimentare", kitchen_features: "bucătărie", metering: "contorizare",
  appliances: "electrocasnice", building_amenities: "dotări clădire", street_arrangement: "amenajare stradă", views: "priveliște",
  misc_features: "alte dotări", storia_auto_renew: "prelungire automată Storia",
};
export const copyFieldLabel = (field: string) => FIELD_LABELS[field] ?? field.replace(/_/g, " ");
