// AC3 — cardul „Proprietari noi în zona ta” de pe Acasă: forma răspunsului, etichetele și zona aleasă.
// Fără importuri de server. Telefonul, numele proprietarului, titlul și descrierea nu fac parte din răspuns.
import { z } from "zod";
import { formatMoney } from "./format";
import { formatListingPlace, listingPriceSuffix } from "./owner-listing-display";
import { ownerPlaceChoiceSchema, parseOwnerPlaces, serializeOwnerPlaces, type OwnerPlaceChoice } from "./owner-places";
import { geographyKey } from "./private-listing-geography";

export const HOME_OWNERS_TITLE = "Proprietari noi în zona ta";
export const HOME_OWNERS_ROWS = 3;
export const HOME_OWNERS_ERROR = "Anunțurile nu s-au putut încărca.";
export const HOME_OWNERS_EMPTY = "Niciun anunț nou sau ieftinit în ultimele 7 zile în zona aleasă.";
export const HOME_OWNERS_ASK_ZONE = "Alege zona în care lucrezi, ca să vezi aici anunțurile noi de la proprietari.";

export const homeOwnersInputSchema = z.object({ places: z.array(ownerPlaceChoiceSchema).max(200).optional() });

/** Rândul întors de `home_new_owner_listings`. */
export type HomeOwnerRow = {
  id: string;
  property_type: string | null;
  transaction_type: string | null;
  rooms: number | null;
  city: string | null;
  zone: string | null;
  neighborhood: string | null;
  county: string | null;
  price: number | string | null;
  currency: string | null;
  surface: number | string | null;
  image: string | null;
  first_seen_at: string | null;
  drop_amount: number | string | null;
  drop_currency: string | null;
};

export type HomeOwnerItem = {
  id: string;
  type: string | null;
  transaction: string | null;
  rooms: number | null;
  place: string;
  price: number | null;
  currency: string | null;
  surface: number | null;
  image: string | null;
  firstSeenAt: string | null;
  drop: { amount: number; currency: string | null } | null;
};

export type HomeOwnersZone = { label: string; places: OwnerPlaceChoice[] };
export type HomeOwnersResult =
  | { allowed: false }
  | { allowed: true; needsZone: true }
  | { allowed: true; needsZone: false; zone: HomeOwnersZone | null; count24: number; items: HomeOwnerItem[] };

const num = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);

/** Numai câmpurile cardului: orice altceva ar veni în rând (telefon, nume, descriere) nu trece mai departe. */
export function toHomeOwnerItem(row: HomeOwnerRow): HomeOwnerItem {
  const drop = num(row.drop_amount);
  const place = formatListingPlace({ neighborhood: row.neighborhood, zone: row.zone, city: row.city, county: row.county }).split(", ").slice(0, 2).join(", ");
  return {
    id: String(row.id),
    type: text(row.property_type),
    transaction: text(row.transaction_type),
    rooms: num(row.rooms),
    place,
    price: num(row.price),
    currency: text(row.currency),
    surface: num(row.surface),
    image: text(row.image),
    firstSeenAt: text(row.first_seen_at),
    drop: drop !== null && drop > 0 ? { amount: drop, currency: text(row.drop_currency) ?? text(row.currency) } : null,
  };
}

const int = (n: number) => new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 0 }).format(n);

/** „12 de ieri”; la zero, „niciunul de ieri”. */
export function ownersCountLabel(count: number): string {
  return count > 0 ? `${int(count)} de ieri` : "niciunul de ieri";
}

/** Tipul anunțului: „Apartament 2 camere”, „Garsonieră”, „Casă 4 camere”; fără tip, „Anunț”. */
export function ownerTypeLabel(item: Pick<HomeOwnerItem, "type" | "rooms">): string {
  const raw = item.type ?? "";
  const base = raw ? raw.charAt(0).toLocaleUpperCase("ro-RO") + raw.slice(1) : "Anunț";
  if (/garsonier/i.test(raw)) return base;
  if (item.rooms === 1 && /apartament/i.test(raw)) return "Garsonieră";
  return item.rooms && item.rooms > 1 ? `${base} ${item.rooms} camere` : base;
}

export function ownerHeadline(item: Pick<HomeOwnerItem, "type" | "rooms" | "place">): string {
  return [ownerTypeLabel(item), item.place].filter(Boolean).join(" · ");
}

export function ownerPriceLabel(item: Pick<HomeOwnerItem, "price" | "currency" | "transaction">): string {
  return item.price === null ? "Preț nespecificat" : `${formatMoney(item.price, item.currency)}${listingPriceSuffix(item.transaction)}`;
}

export function ownerSurfaceLabel(surface: number | null): string | null {
  return surface !== null && surface > 0 ? `${int(surface)} m²` : null;
}

/** „−6.000 €”, „−500 lei”. */
export function ownerDropLabel(drop: { amount: number; currency: string | null }): string {
  const unit = drop.currency === "RON" ? "lei" : !drop.currency || drop.currency === "EUR" ? "€" : drop.currency;
  return `−${int(drop.amount)} ${unit}`;
}

/** Anunț apărut în ultima oră: eticheta „Nou” pulsează o singură dată. */
export function ownerIsFresh(firstSeenAt: string | null, now: Date): boolean {
  if (!firstSeenAt) return false;
  const age = now.getTime() - new Date(firstSeenAt).getTime();
  return age >= 0 && age <= 3_600_000;
}

const clean = (places: readonly OwnerPlaceChoice[]) => parseOwnerPlaces(JSON.stringify(places));

/** Alegerile în forma folosită de filtrul modulului. */
export function normalizeOwnerZone(places: readonly OwnerPlaceChoice[] | undefined): OwnerPlaceChoice[] {
  return places?.length ? clean(places) : [];
}

/** Căutarea listei „Anunțuri particulari” cu aceeași zonă și cele mai noi întâi. */
export function ownersListSearch(places: readonly OwnerPlaceChoice[]): { locuri: string; sortare: "newest" } {
  return { locuri: serializeOwnerPlaces(clean(places)), sortare: "newest" };
}

/** Cheile de localitate încercate pentru agenție: numele întreg, apoi partea dinaintea virgulei sau a „com.”. */
export function agencyCityKeys(city: string | null | undefined): string[] {
  const full = (city ?? "").trim();
  if (!full) return [];
  const first = full.split(/,|\s+com\.?\s+|\s*\(/i)[0] ?? "";
  return [...new Set([geographyKey(full), geographyKey(first)].filter(Boolean))];
}

export function agencyZone(cityLabel: string, cityKey: string, countyKey: string): HomeOwnersZone {
  return { label: cityLabel, places: clean([{ kind: "city", county: countyKey, city: cityKey, zone: "" }]) };
}

/** Zona aleasă se ține minte în browser, separat pentru fiecare utilizator. */
export const homeOwnersZoneKey = (userId: string) => `habitoo:home-owners-zone:${userId}`;
const storedZoneSchema = z.object({ label: z.string().min(1).max(200), places: z.array(ownerPlaceChoiceSchema).min(1).max(200) });
export function parseHomeOwnersZone(raw: string | null | undefined): HomeOwnersZone | null {
  if (!raw) return null;
  try {
    const parsed = storedZoneSchema.parse(JSON.parse(raw));
    const places = clean(parsed.places);
    return places.length ? { label: parsed.label, places } : null;
  } catch {
    return null;
  }
}

/** Numele zonei alese: primul loc și câte mai sunt. */
export function zoneLabel(labels: readonly string[]): string {
  const [first, ...rest] = labels.filter(Boolean);
  if (!first) return "Zona aleasă";
  return rest.length ? `${first} +${rest.length}` : first;
}
