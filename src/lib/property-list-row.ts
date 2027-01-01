import { withPlusVat } from "@/lib/price-vat";
import type { PropertyPortalCell } from "@/lib/portals.functions";

export type PropertyListDetailInput = {
  reference?: string | null;
  district?: string | null;
  city?: string | null;
  surface?: number | null;
  rooms?: number | null;
  floor?: number | null;
};

export function formatPropertyListDetails(property: PropertyListDetailInput): string {
  const location = [property.district, property.city].filter(Boolean).join(", ");
  const floor = property.floor === -1
    ? "demisol"
    : property.floor === 0
      ? "parter"
      : property.floor !== null && property.floor !== undefined
        ? `etaj ${property.floor}`
        : null;
  const rooms = property.rooms
    ? `${property.rooms} ${property.rooms === 1 ? "cameră" : "camere"}`
    : null;

  return [
    property.reference,
    location || null,
    property.surface ? `${new Intl.NumberFormat("ro-RO").format(property.surface)} m²` : null,
    rooms,
    floor,
  ].filter(Boolean).join(" · ");
}

export function formatPropertyListPrice(
  price: number | null | undefined,
  currency: string | null | undefined,
  transaction: string,
  surface: number | null | undefined,
  /** TVA FINAL: butonul „+ TVA” apăsat; altfel prețul apare fără nicio mențiune. */
  plusVat = false,
) {
  if (price === null || price === undefined) return { main: "—", suffix: null, perSquareMeter: null };
  const code = currency || "EUR";
  const amount = new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 0 }).format(Number(price));
  const main = withPlusVat(code === "EUR" ? `${amount} €` : `${amount} ${code}`, { price_plus_vat: plusVat });
  const perSquareMeter = surface && surface > 0
    ? `${new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 0 }).format(Math.round(Number(price) / surface))} ${code === "EUR" ? "€" : code}/m²`
    : null;
  return { main, suffix: transaction === "rent" ? "/lună" : null, perSquareMeter };
}

export type PortalDotTone = "success" | "warning" | "danger" | "neutral";

export function portalDotTone(state: PropertyPortalCell["state"]): PortalDotTone {
  if (state === "published" || state === "in_feed") return "success";
  if (state === "selected" || state === "syncing" || state === "expired") return "warning";
  if (state === "error") return "danger";
  return "neutral";
}

export function portalStateLabel(state: PropertyPortalCell["state"]): string {
  const labels: Record<PropertyPortalCell["state"], string> = {
    published: "Publicat",
    in_feed: "Publicat",
    selected: "selectat",
    syncing: "în curs",
    needs_packet: "Necesită pachet OLX",
    expired: "expirat",
    error: "eroare",
    withdrawn: "Nepublicat",
    not_selected: "Nepublicat",
    not_configured: "neconfigurat",
    coming_soon: "indisponibil momentan",
  };
  return labels[state];
}

export function canShowDeleteAction(allowed: boolean): boolean {
  return allowed;
}

export type PropertyCardInput = {
  status: string;
  transaction_kind: string;
  price?: number | null;
  currency?: string | null;
  price_plus_vat?: boolean | null;
  surface?: number | null;
  floor?: number | null;
  building_floors?: number | null;
};

/** Rândul de sub titlu pe card: suprafața și etajul, numai ce este completat («54 mp, etaj 3 din 8», «58 mp, parter»). */
export function propertyCardFacts(p: Pick<PropertyCardInput, "surface" | "floor" | "building_floors">): string {
  const floor = p.floor === null || p.floor === undefined
    ? null
    : p.floor === -1 ? "demisol" : p.floor === 0 ? "parter"
      : `etaj ${p.floor}${p.building_floors && p.building_floors >= p.floor ? ` din ${p.building_floors}` : ""}`;
  return [p.surface ? `${new Intl.NumberFormat("ro-RO").format(p.surface)} mp` : null, floor].filter(Boolean).join(", ");
}

/** Prețul de pe card («78.500 €», «450 € / lună»); `null` când nu este completat. */
export function propertyCardPrice(p: Pick<PropertyCardInput, "price" | "currency" | "transaction_kind" | "price_plus_vat">): string | null {
  if (p.price === null || p.price === undefined) return null;
  const price = formatPropertyListPrice(p.price, p.currency, p.transaction_kind, null, p.price_plus_vat === true);
  return price.suffix ? `${price.main} / lună` : price.main;
}

const CARD_TAG: Record<string, [string, string]> = {
  draft: ["Ciornă", "#9fb4c8"],
  active: ["Activ", "#4fd1a5"],
  reserved: ["Rezervat", "#ffc94d"],
  negotiation: ["În negociere", "#c3d65c"],
  sold: ["Vândut", "#ff9a62"],
  rented: ["Închiriat", "#ff9a62"],
  expired: ["Expirat", "#ff8a8a"],
  archived: ["Arhivat", "#9fb4c8"],
};

/** Eticheta colorată a stării; un anunț activ de închiriat spune «De închiriat», ca în model. */
export function propertyCardTag(p: Pick<PropertyCardInput, "status" | "transaction_kind">): { label: string; color: string } {
  if (p.status === "active" && p.transaction_kind === "rent") return { label: "De închiriat", color: "#6fc2ff" };
  const [label, color] = CARD_TAG[p.status] ?? [p.status, "#9fb4c8"];
  return { label, color };
}

/** Câte carduri vin pe rând la prima încărcare; restul apar fără întârziere, ca listele lungi să rămână fluide. */
export const STAGGERED_ROWS = 12;
