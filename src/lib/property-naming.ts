/**
 * Cum numește un agent român o proprietate, după tipul ei (browser-safe).
 * Garsoniera nu e niciodată „1 cameră”; terenul are suprafață, nu camere.
 */
export type NamedProperty = {
  property_type: string; rooms?: number | null; surface?: number | null; land_surface?: number | null;
  city?: string | null; district?: string | null;
};
export type NameForm = "definite" | "indefinite" | "bare";

// [fără articol, cu articol hotărât, articol nehotărât]
const NOUNS: Record<string, [string, string, string]> = {
  studio: ["garsonieră", "garsoniera", "o"], apartment: ["apartament", "apartamentul", "un"], house: ["casă", "casa", "o"],
  villa: ["vilă", "vila", "o"], land: ["teren", "terenul", "un"], commercial: ["spațiu comercial", "spațiul comercial", "un"],
  office: ["birou", "biroul", "un"], industrial: ["spațiu industrial", "spațiul industrial", "un"],
  penthouse: ["penthouse", "penthouse-ul", "un"], duplex: ["duplex", "duplexul", "un"],
};
const OTHER: [string, string, string] = ["proprietate", "proprietatea", "o"];

export const isStudioLike = (p: NamedProperty) => p.property_type === "studio" || (p.property_type === "apartment" && Number(p.rooms) === 1);
export const formatClientPrice = (price: number, currency: string | null | undefined) => `${Number(price).toLocaleString("ro-RO")} ${!currency || currency === "EUR" ? "€" : currency}`;
export const formatClientSurface = (surface: number) => `${Number(surface).toLocaleString("ro-RO")} mp`;

/** „apartamentul cu 2 camere din Militari”, „o garsonieră în Chiajna”, „teren de 500 mp”. Zona sau orașul doar dacă există. */
export function propertyName(p: NamedProperty, form: NameForm = "definite", place: "din" | "în" | null = form === "definite" ? "din" : "în", possessive = false): string {
  const [bare, definite, article] = isStudioLike(p) ? NOUNS.studio! : NOUNS[p.property_type] ?? OTHER;
  let name = form === "definite" ? definite : form === "indefinite" ? `${article} ${bare}` : bare;
  if (possessive) name += " dumneavoastră"; // „apartamentul dumneavoastră cu 2 camere”
  if (p.property_type === "apartment" && Number(p.rooms) >= 2) name += ` cu ${Number(p.rooms)} camere`;
  if (p.property_type === "land") {
    const area = Number(p.land_surface ?? p.surface);
    if (area > 0) name += ` de ${formatClientSurface(area)}`;
  }
  const where = p.district?.trim() || p.city?.trim();
  return place && where ? `${name} ${place} ${where}` : name;
}
