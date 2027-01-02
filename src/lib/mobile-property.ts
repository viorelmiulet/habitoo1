/** Reguli pure pentru adăugarea și editarea proprietăților din aplicația de telefon (aceleași ca în formularul de pe site). */
import type { z } from "zod/v4";

import type { PropertyFields } from "@/lib/api-schemas/mobile";
import { commissionFieldValue } from "@/lib/property-commission";
import { landRequiredErrors, landRequiredMessage, streetSurfaceOf, withStreetSurface } from "@/lib/property-land-required";
import { hasTransactionSelection, transactionPayload, type TransactionValue } from "@/lib/property-transaction";

export type MobilePropertyFields = z.infer<typeof PropertyFields>;

export const NO_TRANSACTION_MESSAGE = "Alege tipul tranzacției: de vânzare, de închiriere sau ambele.";

function transactionOf(fields: MobilePropertyFields): TransactionValue {
  return {
    for_sale: fields.forSale,
    for_rent: fields.forRent,
    sale_price: fields.salePrice,
    sale_currency: fields.saleCurrency,
    rent_price: fields.rentPrice,
    rent_currency: fields.rentCurrency,
    // MA2: netrimis de o aplicație mai veche → coloana nu se scrie, deci valoarea din anunț rămâne.
    ...(typeof fields.pricePlusVat === "boolean" ? { price_plus_vat: fields.pricePlusVat } : {}),
  };
}

/** Coloanele scrise la salvare. Câmpurile de teren se ating doar la terenuri; restul bifelor străzii se păstrează. */
export function propertyColumns(fields: MobilePropertyFields, existingStreetArrangement: unknown): Record<string, unknown> {
  const land = fields.propertyType === "land";
  return {
    title: fields.title,
    property_type: fields.propertyType,
    ...transactionPayload(transactionOf(fields)),
    rooms: fields.rooms,
    bathrooms: fields.bathrooms,
    usable_surface: fields.usableSurface,
    land_surface: fields.landSurface,
    floor_label: fields.floorLabel || null,
    floor: fields.floor,
    building_floors: fields.buildingFloors,
    build_year: fields.buildYear,
    city: fields.locality?.name || null,
    county: fields.locality?.county || null,
    county_siruta_code: fields.locality?.countySirutaCode ?? null,
    uat_siruta_code: fields.locality?.uatSirutaCode ?? null,
    locality_siruta_code: fields.locality?.sirutaCode ?? null,
    district: fields.district || null,
    address: fields.address || null,
    description: fields.description || null,
    internal_notes: fields.internalNotes || null,
    owner_contact_id: fields.ownerContactId,
    commission: commissionFieldValue(fields.commission),
    ...(land
      ? {
          destination: fields.landType || null,
          street_frontage: fields.streetFrontage,
          street_arrangement: withStreetSurface(existingStreetArrangement, fields.streetSurface),
        }
      : {}),
  };
}

/** De ce nu se poate salva; null când formularul e valid. */
export function propertySaveProblem(fields: MobilePropertyFields, existingStreetArrangement: unknown = null): string | null {
  if (!hasTransactionSelection(transactionOf(fields))) return NO_TRANSACTION_MESSAGE;
  return landRequiredMessage(landRequiredErrors(propertyColumns(fields, existingStreetArrangement)));
}

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const number = (value: unknown): number | null => (value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? null : Number(value));
const whole = (value: unknown): number | null => {
  const n = number(value);
  return n === null ? null : Math.trunc(n);
};

/** Rândul din `properties` → valorile formularului, compatibil cu anunțurile vechi (doar `price` și `transaction_kind`). */
export function propertyFormValues(row: Record<string, unknown>) {
  const flagged = row["for_sale"] === true || row["for_rent"] === true;
  const forRent = flagged ? row["for_rent"] === true : row["transaction_kind"] === "rent";
  const forSale = flagged ? row["for_sale"] === true : !forRent;
  const city = text(row["city"]);
  return {
    title: text(row["title"]),
    propertyType: text(row["property_type"]) || "apartment",
    forSale,
    forRent,
    salePrice: number(row["sale_price"]) ?? (forSale && !forRent ? number(row["price"]) : null),
    saleCurrency: text(row["sale_currency"]) || (forSale ? text(row["currency"]) : "") || "EUR",
    rentPrice: number(row["rent_price"]) ?? (forRent && !forSale ? number(row["price"]) : null),
    rentCurrency: text(row["rent_currency"]) || (forRent && !forSale ? text(row["currency"]) : "") || "EUR",
    pricePlusVat: row["price_plus_vat"] === true,
    rooms: whole(row["rooms"]),
    bathrooms: whole(row["bathrooms"]),
    usableSurface: number(row["usable_surface"]),
    landSurface: number(row["land_surface"]),
    floorLabel: text(row["floor_label"]) || null,
    floor: whole(row["floor"]),
    buildingFloors: whole(row["building_floors"]),
    buildYear: whole(row["build_year"]),
    locality: city
      ? {
          name: city,
          county: text(row["county"]),
          sirutaCode: whole(row["locality_siruta_code"]),
          uatSirutaCode: whole(row["uat_siruta_code"]),
          countySirutaCode: whole(row["county_siruta_code"]),
        }
      : null,
    district: text(row["district"]),
    address: text(row["address"]),
    description: text(row["description"]),
    internalNotes: text(row["internal_notes"]),
    ownerContactId: text(row["owner_contact_id"]) || null,
    commission: text(row["commission"]),
    landType: text(row["destination"]) || null,
    streetFrontage: number(row["street_frontage"]),
    streetSurface: streetSurfaceOf(row["street_arrangement"]),
  };
}

/** Ordinea galeriei după alegerea copertei: poza aleasă prima, restul în ordinea lor. */
export function coverFirst(ids: readonly string[], coverId: string): string[] {
  return ids.includes(coverId) ? [coverId, ...ids.filter((id) => id !== coverId)] : [...ids];
}

/** Calea unei poze încărcate din telefon; trebuie să stea în folderul proprietății. */
export function photoPathBelongs(path: string, organizationId: string, propertyId: string): boolean {
  return path.startsWith(`${organizationId}/${propertyId}/`) && !path.includes("..") && /\.jpe?g$/i.test(path);
}

/**
 * Bifele trimise la coadă: numai portalurile pe care telefonul le-a trimis în cerere. Un portal netrimis (apărut după
 * ce ecranul a fost încărcat, sau necunoscut unei aplicații mai vechi) rămâne neatins, ca și cele programate pe site.
 */
export function portalSelections(
  cells: readonly { portalId: string; availability: string; selected: boolean; promotionFlag: boolean; promoted: boolean }[],
  wanted: readonly { portalId: string; enabled: boolean }[],
  scheduled: ReadonlySet<string>,
): { portalId: string; enabled: boolean; promoted?: boolean }[] {
  const asked = new Map(wanted.map((item) => [item.portalId, item.enabled]));
  return cells
    .filter((cell) => cell.availability === "available" && !scheduled.has(cell.portalId) && asked.has(cell.portalId))
    .map((cell) => {
      const enabled = asked.get(cell.portalId) === true;
      // Promovarea salvată se păstrează cât anunțul rămâne bifat: telefonul nu o schimbă.
      return { portalId: cell.portalId, enabled, ...(cell.promotionFlag ? { promoted: enabled && cell.promoted } : {}) };
    });
}
