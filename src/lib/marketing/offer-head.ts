import { publicHead } from "@/components/marketing/public-head";
import type { PublicOffer } from "@/lib/public-offer.functions";
import { offerOgMeta } from "@/lib/share";
import { offerJsonLd, offerSeoDescription, offerSeoTitle } from "./offer-seo";

/** Head of /oferta/<slug>: the share image is the offer's first photo, else the shared cover. */
export function offerHead(offer: PublicOffer) {
  // Search title and description are built from the offer's data; the share title stays the agent's title.
  const title = offerSeoTitle(offer);
  const description = offerSeoDescription(offer);
  const ogTitle = `${offer.title} — ${offer.city ?? "România"} | Habitoo`;
  // Only eligible offers are indexed; others stay reachable but noindex.
  const og = offerOgMeta(offer);
  const hasPhoto = Boolean(offer.images[0]);
  const path = `/oferta/${offer.slug ?? offer.id}`;
  const jsonLd = offer.slug ? offerJsonLd({ ...offer, slug: offer.slug, agent: offer.agent, image: hasPhoto ? og.image : null }) : undefined;
  const head = publicHead({
    path, title, description, ogTitle, ogDescription: og.description, noindex: !offer.indexable,
    ...(jsonLd ? { jsonLd } : {}),
    ...(hasPhoto ? { ogImage: og.image, ogImageAlt: offer.title, ogImageSize: og.width && og.height ? { width: og.width, height: og.height } : null } : {}),
  });
  if (offer.canonicalUrl) head.links = head.links.map((l) => (l.rel === "canonical" ? { ...l, href: offer.canonicalUrl! } : l));
  head.meta = head.meta.map((m) => (m["property"] === "og:site_name" ? { ...m, content: og.siteName } : m));
  return head;
}
