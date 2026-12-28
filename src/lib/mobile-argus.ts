// Fila „Argus” pe telefon: reguli pure (testate fără rețea). Anunțurile normalizate de site capătă forma
// contractului aplicației; telefoanele nu trec pe aici, iar erorile Argus devin refuzuri cu mesajul lor în română.
import { ArgusError } from "./argus/errors";
import type { ArgusPropertyCard, ArgusPropertyDetailData, ArgusSearchInput, ArgusSearchResult } from "./argus/search.shared";

/** Câte rezultate dă Argus pe pagină; aceeași presupunere ca paginarea de pe site. */
export const MOBILE_ARGUS_PAGE_SIZE = 20;

export type MobileArgusFilters = {
  page?: number | undefined;
  transaction?: "sale" | "rent" | undefined;
  propertyType?: number | undefined;
  rooms?: number[] | undefined;
  priceMin?: number | undefined;
  priceMax?: number | undefined;
  surfaceMin?: number | undefined;
  surfaceMax?: number | undefined;
  countyId?: number | undefined;
  cityId?: number | undefined;
  areaIds?: number[] | undefined;
  listedBy?: "owner" | "all" | undefined;
};

/** Filtrele telefonului, ca filtrele filei de pe site: doar ce e ales; fără alegere, doar anunțuri de la proprietari. */
export function mobileArgusSearchInput(input: MobileArgusFilters): ArgusSearchInput {
  const set = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined && !(Array.isArray(value) && value.length === 0)));
  return { ...set, page: input.page ?? 1, listedBy: input.listedBy ?? "owner" } as ArgusSearchInput;
}

const web = (value: string | null | undefined): string | null => (value && /^https?:\/\//i.test(value.trim()) ? value.trim() : null);

const day = (value: string | null): string | null => {
  const found = value ? /^\d{4}-\d{2}-\d{2}/.exec(value) : null;
  return found ? found[0] : null;
};

export function toMobileArgusListing(card: ArgusPropertyCard) {
  const place = [card.area, card.city, card.county].filter(Boolean).join(", ");
  return {
    id: card.id,
    title: card.title ?? "Anunț fără titlu",
    price: card.price,
    currency: card.currency,
    rooms: card.rooms,
    surface: card.surface,
    yearBuilt: card.yearBuilt,
    floor: card.floor,
    place: place || null,
    sourceName: card.sourceName,
    url: web(card.url),
    date: day(card.date),
    listedByLabel: card.listedByLabel,
    transactionLabel: card.transactionLabel,
    propertyTypeLabel: card.propertyTypeLabel,
    hasImage: card.hasImage,
  };
}

export function toMobileArgusPage(result: ArgusSearchResult, page: number) {
  const total = Math.max(0, Number(result.total) || 0);
  return {
    listings: result.items.map(toMobileArgusListing),
    total,
    page,
    // O pagină goală oprește derularea chiar dacă totalul spune altceva.
    hasMore: result.items.length > 0 && page * MOBILE_ARGUS_PAGE_SIZE < total,
  };
}

/** Numele detaliilor, ca în fișa de pe site. */
const DETAIL_LABELS: Record<string, string> = {
  rooms: "Camere",
  living_area: "Suprafață utilă (m²)",
  built_area: "Suprafață construită (m²)",
  lot_size_sqm: "Suprafață teren (m²)",
  year_built: "An construcție",
  bathrooms: "Băi",
  balconies: "Balcoane",
  floors_number_text: "Etaj",
};

export function toMobileArgusDetail(detail: ArgusPropertyDetailData) {
  const images = detail.images
    .map((image) => ({ full: web(image.full), thumb: web(image.thumb) }))
    .filter((image): image is { full: string; thumb: string | null } => image.full !== null);
  const { position } = detail;
  return {
    ...toMobileArgusListing(detail),
    description: detail.description,
    images,
    details: Object.entries(detail.details).map(([key, value]) => ({ label: DETAIL_LABELS[key] ?? key.replace(/_/g, " "), value: String(value) })),
    mapUrl: position ? `https://www.openstreetmap.org/?mlat=${position.lat}&mlon=${position.lon}#map=16/${position.lat}/${position.lon}` : null,
  };
}

/**
 * Ce află telefonul dintr-o eroare Argus: starea și mesajul în română. Cheia, tokenul și răspunsul brut nu apar în
 * mesajele Argus; codul HTTP al unui refuz se scoate din text.
 */
export function mobileArgusRefusal(problem: unknown): { status: number; message: string } | null {
  if (!(problem instanceof ArgusError)) return null;
  switch (problem.kind) {
    case "config":
    case "auth":
      return { status: 409, message: problem.message };
    case "quota":
    case "rate_limit":
      return { status: 429, message: problem.message };
    case "network":
      return { status: 424, message: problem.message };
    default:
      return { status: 424, message: "Argus a respins cererea. Încearcă din nou." };
  }
}
