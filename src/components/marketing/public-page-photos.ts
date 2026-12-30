import features from "@/assets/public-photos/functionalitati.webp.asset.json";
import acp from "@/assets/public-photos/acp.webp.asset.json";
import pricing from "@/assets/public-photos/preturi.webp.asset.json";
import about from "@/assets/public-photos/despre.webp.asset.json";
import blog from "@/assets/public-photos/blog.webp.asset.json";
import contact from "@/assets/public-photos/contact.webp.asset.json";
import commissions from "@/assets/public-photos/comisioane.webp.asset.json";
import propertyImport from "@/assets/public-photos/import-proprietati.webp.asset.json";

/**
 * Fotografiile vechi ale paginilor publice. Din SP3 nu mai apar pe nicio pagină (locul lor l-au luat copertele desenate)
 * și nici în imaginile de distribuire; rămân doar ca imagini ale paginilor în `sitemap-pages.xml` (`PAGE_IMAGES`),
 * care nu se schimbă fără o cerere anume.
 */
export const publicPagePhotos = {
  features: { src: features.url },
  acp: { src: acp.url },
  pricing: { src: pricing.url },
  about: { src: about.url },
  blog: { src: blog.url },
  contact: { src: contact.url },
  commissions: { src: commissions.url },
  propertyImport: { src: propertyImport.url },
} as const;
