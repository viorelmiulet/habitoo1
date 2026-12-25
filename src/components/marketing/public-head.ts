import type { LinkHTMLAttributes } from "react";
import { SITE_URL, SITE_NAME } from "./public-identity";
import { flattenGraphNodes, publicGraphJsonLd } from "./structured-data";
import { contentModified } from "@/lib/marketing/content-revisions";
import { FEATURE_PAGES } from "@/lib/marketing/feature-pages";
import { INTEGRATION_PAGES, DYNAMIC_INTEGRATION_PAGES } from "@/lib/portals/integration-pages";

/** Pages with their own 1200×630 cover in public/assets/page-og/. Every other public page shares OG_IMAGE_URL. */
export const PUBLIC_COVER_PATHS: ReadonlySet<string> = new Set(["/", "/functionalitati", "/anunturi-proprietari", "/analiza-comparativa-de-piata", "/colaborare-intre-agentii", "/comisioane-agenti-imobiliari", "/import-proprietati", "/preturi", "/despre", "/contact", "/integrari", "/dezvoltatori", "/extensie-chrome", "/aplicatie-mobila", "/intrebari-frecvente", "/blog", "/agentii", "/termeni", "/politica-de-confidentialitate", "/comparatie", "/comparatie/cost-crm-pe-agentie-vs-pe-agent", "/alternative", "/integrari/vand-ro", "/integrari/cauta-ro", "/integrari/propri-ro", ...FEATURE_PAGES.map(p=>`/functionalitati/${p.slug}`), ...INTEGRATION_PAGES.map(p=>`/integrari/${p.slug}`), ...DYNAMIC_INTEGRATION_PAGES.map(p=>`/integrari/${p.slug}`)]);

export const publicCoverFile = (path: string) => `${path === "/" ? "home" : path.slice(1).replaceAll("/", "--")}.jpg`;

export { SITE_URL, SITE_NAME } from "./public-identity";
export const OG_IMAGE_URL = `${SITE_URL}/assets/og-cover.jpg`;

const FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600&family=Manrope:wght@400;600;700&display=swap";

type PublicHeadOptions = {
  path: string;
  title: string;
  description: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  /** Alt text for a page-specific `ogImage`; defaults to the page title. */
  ogImageAlt?: string;
  /** Real size of `ogImage`; null when unknown (no size tags). Defaults to 1200×630. */
  ogImageSize?: { width: number; height: number } | null;
  preloadImage?: string;
  jsonLd?: Record<string, unknown> | Record<string, unknown>[];
  /** true: error and private pages (`noindex, nofollow`). "follow": a public page kept out of the index whose links should still be crawled. */
  noindex?: boolean | "follow";
};

/**
 * Head metadata for public (marketing) routes: unique title/description,
 * Open Graph, canonical, brand fonts and optional JSON-LD.
 */
export function publicHead({
  path,
  title,
  description,
  ogTitle,
  ogDescription,
  ogImage: _ogImage,
  ogImageAlt,
  ogImageSize,
  preloadImage,
  jsonLd,
  noindex,
}: PublicHeadOptions) {
  const url = `${SITE_URL}${path === "/" ? "/" : path}`;
  const cover = PUBLIC_COVER_PATHS.has(path);
  const image = cover ? `${SITE_URL}/assets/page-og/${publicCoverFile(path)}?v=rd2` : _ogImage || OG_IMAGE_URL;
  const custom = !cover && Boolean(_ogImage);
  const imageAlt = custom && ogImageAlt ? ogImageAlt : `${title} — Habitoo CRM`;
  const imageSize = custom && ogImageSize !== undefined ? ogImageSize : { width: 1200, height: 630 };
  const modified = contentModified(path);
  const nodes = flattenGraphNodes(jsonLd);
  const pageId = `${url}#webpage`;
  const pageNode = { "@type": "WebPage", "@id": pageId, url, name: title, description, inLanguage: "ro", isPartOf: { "@id": `${SITE_URL}/#website` }, ...(modified ? { dateModified: modified } : {}), primaryImageOfPage: { "@type": "ImageObject", url: image } };
  const existingPage = nodes.find(node => node["@id"] === pageId);
  const graphNodes = [...nodes.filter(node => node["@id"] !== pageId), { ...pageNode, ...existingPage, ...(modified ? { dateModified: modified } : {}) }];
  const meta: Array<Record<string, string>> = [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: ogTitle ?? title },
    { property: "og:description", content: ogDescription ?? description },
    { property: "og:type", content: "website" },
    { property: "og:url", content: url },
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:locale", content: "ro_RO" },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "theme-color", content: "#05080F" },
    { name: "twitter:title", content: ogTitle ?? title },
    { name: "twitter:description", content: ogDescription ?? description },
  ];
  meta.push({ property: "og:image", content: image }, { property: "og:image:alt", content: imageAlt });
  if (imageSize) meta.push({ property: "og:image:width", content: String(imageSize.width) }, { property: "og:image:height", content: String(imageSize.height) });
  meta.push({ name: "twitter:image", content: image }, { name: "twitter:image:alt", content: imageAlt });
  if (noindex) meta.push({ name: "robots", content: noindex === "follow" ? "noindex, follow" : "noindex, nofollow" });

  const links: Array<LinkHTMLAttributes<HTMLLinkElement>> = [
    { rel: "canonical", href: url },
    { rel: "preconnect", href: "https://fonts.googleapis.com" },
    { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
    { rel: "stylesheet", href: FONTS_HREF },
  ];
  if (preloadImage) links.push({ rel: "preload", as: "image", href: preloadImage, fetchPriority: "high" });

  return {
    meta,
    links,
    scripts: [
          {
            type: "application/ld+json",
            children: JSON.stringify(publicGraphJsonLd(graphNodes)),
          },
        ],
  };
}
