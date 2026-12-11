export const PARTNER_OFFERS_PAGE_SIZE = 24;
export type PartnerOfferView = "cards" | "list";
export type PartnerOfferSort = "newest" | "price-asc" | "price-desc" | "commission-desc";
export const PARTNER_OFFER_SORTS = {
  newest: { column: "created_at", ascending: false },
  "price-asc": { column: "price", ascending: true },
  "price-desc": { column: "price", ascending: false },
  "commission-desc": { column: "collab_commission_percent", ascending: false },
} as const;
export function partnerOfferViewKey(userId: string) { return `habitoo-partner-offers-view:${userId}`; }
export function parsePartnerOfferView(value: string | null): PartnerOfferView { return value === "list" ? "list" : "cards"; }
export function nextPartnerOfferOffset(loaded: number, total: number) { return loaded < total ? loaded : undefined; }
/**
 * CO3: o copie dintr-un ansamblu (are și ansamblu, și anunț original) nu e ofertă în Colaborare, chiar dacă păstrează
 * bifa originalului; oferta rămâne originalul. Filtrul e forma PostgREST a regulii; `import_collaboration_offer` o repetă.
 */
export const COLLABORATION_COPY_EXCLUSION = "development_id.is.null,cloned_from_property_id.is.null";
export function isDevelopmentCopy(row: { development_id?: string | null; cloned_from_property_id?: string | null }) {
  return Boolean(row.development_id && row.cloned_from_property_id);
}
