/** Linkul public Habitoo al unei oferte, pentru mesaje către clienți. Browser-safe. */
import { isOfferIndexable, isUuid, offerAbsoluteUrl } from "./offer-seo";

export type OfferLinkProperty = {
  public_slug?: string | null;
  publish_status?: string | null;
  status?: string | null;
  deleted_at?: string | null;
  archived_at?: string | null;
  /** Agenția este ascunsă de pe site-ul public. */
  agencyHidden?: boolean | null;
};

/**
 * `https://www.habitoo.ro/oferta/{public_slug}` numai pentru oferte publice și
 * indexabile (aceeași regulă ca pagina ofertei); altfel null. Niciodată cu UUID.
 */
export function publicOfferLink(property: OfferLinkProperty | null | undefined): string | null {
  const slug = property?.public_slug?.trim();
  if (!property || !slug || isUuid(slug)) return null;
  const indexable = isOfferIndexable({
    slug,
    publishStatus: property.publish_status ?? "",
    status: property.status ?? "",
    deletedAt: property.deleted_at ?? null,
    archivedAt: property.archived_at ?? null,
    agencyHidden: Boolean(property.agencyHidden),
  });
  return indexable ? offerAbsoluteUrl(slug) : null;
}
