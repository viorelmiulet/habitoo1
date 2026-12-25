import { propertyTypeLabels } from "@/lib/labels";

/** Browser-safe SEO helpers for public offer pages (/oferta/{slug}). Mirrors public.offer_slug in the database. */
export const OFFER_SITE = "https://www.habitoo.ro";
export const LOVABLE_PUBLISHED_SITE = "https://habitoocrm.lovable.app";
export const OFFER_SITEMAP_PAGE_SIZE = 45000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);

const TYPE_WORDS: Record<string, string> = {
  apartment: "apartament", studio: "garsoniera", house: "casa", villa: "vila", land: "teren", commercial: "spatiu-comercial",
  office: "birou", industrial: "spatiu-industrial", penthouse: "penthouse", duplex: "duplex",
};
export function slugPart(text: string | null | undefined): string {
  return (text ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[şș]/g, "s").replace(/[ţț]/g, "t")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
export type SlugInput = { propertyType: string | null; rooms: number | null; district: string | null; city: string | null; reference: string };
export function offerSlug(input: SlugInput, max = 90): string {
  const type = TYPE_WORDS[(input.propertyType ?? "").toLowerCase()] ?? slugPart(input.propertyType);
  let prefix = type;
  if (input.rooms && input.rooms > 0 && type !== "garsoniera" && type !== "teren") prefix = [prefix, `${input.rooms}-${input.rooms === 1 ? "camera" : "camere"}`].filter(Boolean).join("-");
  let zone = slugPart(input.district); let city = slugPart(input.city);
  if (zone === city) zone = "";
  const tail = slugPart(input.reference);
  const trim = (s: string, over: number) => s.slice(0, Math.max(s.length - over, 0)).replace(/^-+|-+$/g, "");
  for (;;) {
    const s = [prefix, zone, city, tail].filter(Boolean).join("-");
    if (s.length <= max) return s;
    const over = s.length - max;
    if (zone) zone = trim(zone, over); else if (city) city = trim(city, over); else if (prefix) prefix = trim(prefix, over); else return tail.slice(-max);
  }
}
export const offerPath = (slug: string) => `/oferta/${slug}`;
export const offerAbsoluteUrl = (slug: string) => `${OFFER_SITE}${offerPath(slug)}`;

export type OfferEligibility = { publishStatus: string; status: string; deletedAt: string | null; archivedAt: string | null; agencyHidden: boolean; slug: string | null };
export function isOfferIndexable(o: OfferEligibility): boolean {
  return Boolean(o.slug) && o.publishStatus === "published" && !o.deletedAt && !o.archivedAt && ["active", "reserved", "negotiation"].includes(o.status) && !o.agencyHidden;
}
/** Copies of development units point at the eligible original; otherwise at themselves. */
export function offerCanonicalUrl(ownSlug: string, original: OfferEligibility | null): string {
  return original && isOfferIndexable(original) ? offerAbsoluteUrl(original.slug!) : offerAbsoluteUrl(ownSlug);
}

const TITLE_TYPES: Record<string, string> = { house: "Casă", villa: "Vilă", penthouse: "Penthouse", duplex: "Duplex", industrial: "Spațiu industrial" };
const LAND = new Set(["land"]);
const NO_FLOOR = new Set(["land", "house", "villa"]);
const PLACE_TYPES = new Set(["land", "office", "commercial", "industrial"]);
const APARTMENT_TYPES = new Set(["apartment", "studio", "penthouse", "duplex"]);
const HOUSE_TYPES = new Set(["house", "villa"]);
const positive = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

export type OfferSeoInput = {
  propertyType: string | null; transactionKind: string; rooms: number | null; usableSurface: number | null; surface: number | null; landSurface: number | null;
  floor: number | null; district: string | null; city: string | null; price: number | null; currency: string; agencyName: string | null; reference: string | null;
};

/** „Apartament 2 camere”, „Garsonieră”, „Teren”: a studio or one-room apartment is always „Garsonieră”, land never has rooms. */
function offerKindLabel(o: Pick<OfferSeoInput, "propertyType" | "rooms">): string {
  const type = (o.propertyType ?? "").toLowerCase();
  if (type === "studio" || (type === "apartment" && o.rooms === 1)) return "Garsonieră";
  const label = TITLE_TYPES[type] ?? propertyTypeLabels[type] ?? "Proprietate";
  return !LAND.has(type) && positive(o.rooms) ? `${label} ${o.rooms} ${o.rooms === 1 ? "cameră" : "camere"}` : label;
}
const dealLabel = (o: Pick<OfferSeoInput, "transactionKind">) => (o.transactionKind === "rent" ? "de închiriat" : "de vânzare");
/** Zone and city, each once: a zone equal to the city (or repeating it before a comma) is dropped. */
function offerPlace(o: Pick<OfferSeoInput, "district" | "city">): { zone: string; city: string } {
  const city = clean(o.city);
  const zone = clean(o.district).split(",").map((part) => part.trim()).filter((part) => part && slugPart(part) !== slugPart(city)).join(", ");
  return { zone, city };
}
function offerSurface(o: Pick<OfferSeoInput, "propertyType" | "usableSurface" | "surface" | "landSurface">): { value: number; unit: string } | null {
  const land = LAND.has((o.propertyType ?? "").toLowerCase());
  if (land) return positive(o.landSurface) ? { value: Math.round(o.landSurface), unit: "mp" } : positive(o.surface) ? { value: Math.round(o.surface), unit: "mp" } : null;
  return positive(o.usableSurface) ? { value: Math.round(o.usableSurface), unit: "mp utili" } : positive(o.surface) ? { value: Math.round(o.surface), unit: "mp" } : null;
}
function cutAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1);
  const at = cut.lastIndexOf(" ");
  return (at > 0 ? cut.slice(0, at) : text.slice(0, max)).replace(/[\s,;:–|-]+$/, "");
}

/** Same text in every runtime (Intl currency output differs between server and browsers): „85.000 €”, other currencies by code. */
function seoPrice(value: number, currency: string): string {
  const amount = String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const code = clean(currency).toUpperCase() || "EUR";
  return `${amount} ${code === "EUR" ? "€" : code}`;
}

/** Limit of the title before „ | {referință}”; the reference is always appended in full. */
export const OFFER_TITLE_MAX = 65;
export const OFFER_DESCRIPTION_MAX = 158;

/** „{Tip} {n camere} de vânzare|închiriat, {zonă}, {oraș} – {suprafață} mp | {referință}”. Over the limit the surface goes first, then the zone; the reference always stays. */
export function offerSeoTitle(o: OfferSeoInput): string {
  const head = `${offerKindLabel(o)} ${dealLabel(o)}`;
  const { zone, city } = offerPlace(o);
  const surface = offerSurface(o);
  const reference = clean(o.reference);
  const build = (withSurface: boolean, withZone: boolean) =>
    [[head, withZone ? zone : "", city].filter(Boolean).join(", "), withSurface && surface ? `${surface.value} mp` : ""].filter(Boolean).join(" – ");
  const fits = ([[true, true], [false, true], [false, false]] as const).map(([withSurface, withZone]) => build(withSurface, withZone)).find((text) => text.length <= OFFER_TITLE_MAX);
  return [fits ?? cutAtWord(build(false, false), OFFER_TITLE_MAX), reference].filter(Boolean).join(" | ");
}

/** One sentence from the offer's own data, never the agent's text; at most 158 characters, cut at a word. */
export function offerSeoDescription(o: OfferSeoInput): string {
  const { zone, city } = offerPlace(o);
  const place = [zone, city].filter(Boolean).join(", ");
  const surface = offerSurface(o);
  const type = (o.propertyType ?? "").toLowerCase();
  const floor = o.floor !== null && Number.isFinite(o.floor) && o.floor >= 0 && !NO_FLOOR.has(type) ? (o.floor === 0 ? "parter" : `etaj ${o.floor}`) : "";
  const price = positive(o.price) ? `${seoPrice(o.price, o.currency)}${o.transactionKind === "rent" ? "/lună" : ""}` : "preț la cerere";
  const agency = clean(o.agencyName);
  const reference = clean(o.reference);
  const lead = `${offerKindLabel(o)} ${dealLabel(o)}${place ? ` în ${place}` : ""}`;
  const build = (withFloor: boolean, withAgency: boolean, withZone: boolean) => {
    const start = withZone ? lead : `${offerKindLabel(o)} ${dealLabel(o)}${city ? ` în ${city}` : ""}`;
    const facts = [surface ? `${surface.value} ${surface.unit}` : "", withFloor ? floor : "", price].filter(Boolean).join(", ");
    const source = [withAgency && agency ? `Ofertă ${agency}` : "", reference ? (withAgency && agency ? `ref. ${reference}` : `Ref. ${reference}`) : ""].filter(Boolean).join(", ");
    return `${start}: ${facts}.${source ? ` ${source}.` : ""}`;
  };
  for (const [withFloor, withAgency, withZone] of [[true, true, true], [false, true, true], [false, false, true], [false, false, false]] as const) {
    const text = build(withFloor, withAgency, withZone);
    if (text.length <= OFFER_DESCRIPTION_MAX) return text;
  }
  return cutAtWord(build(false, false, false), OFFER_DESCRIPTION_MAX);
}

export type OfferCrumb = { name: string; path: string };
type CrumbInput = { id?: string; slug: string | null; title: string; agencyName: string | null; agent?: { agencySlug: string | null } | undefined };
/** Acasă › Agenții › {agenția} › {oferta}; without a public agency page: Acasă › {oferta}. One list for the visible trail and its JSON-LD. */
export function offerBreadcrumbItems(o: CrumbInput): OfferCrumb[] {
  const agencySlug = o.agent?.agencySlug; const agencyName = clean(o.agencyName);
  return [
    { name: "Acasă", path: "/" },
    ...(agencySlug && agencyName ? [{ name: "Agenții", path: "/agentii" }, { name: agencyName, path: `/agentii/${agencySlug}` }] : []),
    { name: o.title, path: offerPath(o.slug ?? o.id ?? "") },
  ];
}

type LdOffer = { slug: string; title: string; description: string | null; price: number | null; currency: string; transactionKind: string; city: string | null; county: string | null; district: string | null; agencyName: string | null; image: string | null; updatedAt: string;
  propertyType?: string | null; rooms?: number | null; usableSurface?: number | null; surface?: number | null;
  agent?: { agencySlug: string | null; fullName: string | null; avatarUrl: string | null; phone: string | null; phoneIsAgent?: boolean } };

/** schema.org subject of the listing. Rooms and floor size exist only on Accommodation types, never on Place (land, offices, commercial). */
function offerAbout(o: LdOffer, address: Record<string, unknown>): Record<string, unknown> {
  const type = (o.propertyType ?? "").toLowerCase();
  if (PLACE_TYPES.has(type)) return { "@type": "Place", address };
  const size = positive(o.usableSurface) ? o.usableSurface : positive(o.surface) ? o.surface : null;
  return {
    "@type": APARTMENT_TYPES.has(type) ? "Apartment" : HOUSE_TYPES.has(type) ? "House" : "Accommodation",
    ...(positive(o.rooms) ? { numberOfRooms: o.rooms } : {}),
    ...(size ? { floorSize: { "@type": "QuantitativeValue", value: size, unitCode: "MTK" } } : {}),
    address,
  };
}

export function offerJsonLd(o: LdOffer) {
  const url = offerAbsoluteUrl(o.slug);
  const agencyUrl = o.agent?.agencySlug ? `${OFFER_SITE}/agentii/${o.agent.agencySlug}` : null;
  const agencyId = agencyUrl ? `${agencyUrl}#agency` : `${url}#agency`;
  const agency = o.agencyName ? { "@type": "RealEstateAgent", "@id": agencyId, name: o.agencyName, ...(agencyUrl ? { url: agencyUrl } : {}) } : null;
  const person = agency && o.agent?.fullName ? {
    "@type": "Person", "@id": `${url}#agent`, name: o.agent.fullName,
    ...(o.agent.avatarUrl ? { image: `${OFFER_SITE}${o.agent.avatarUrl}` } : {}), ...(o.agent.phone && o.agent.phoneIsAgent ? { telephone: o.agent.phone } : {}),
    worksFor: { "@id": agencyId },
  } : null;
  const offeredBy = person ? person["@id"] : agency ? agencyId : null;
  const address = { "@type": "PostalAddress", addressCountry: "RO", ...(o.city ? { addressLocality: o.city } : {}), ...(o.county ? { addressRegion: o.county } : {}) };
  const description = clean(o.description).slice(0, 500);
  const listing: Record<string, unknown> = {
    "@type": "RealEstateListing", "@id": `${url}#listing`, url, name: o.title, inLanguage: "ro", dateModified: o.updatedAt,
    ...(description ? { description } : {}), ...(o.image ? { image: o.image } : {}),
    about: offerAbout(o, address),
    contentLocation: { "@type": "Place", address },
    offers: {
      "@type": "Offer", "@id": `${url}#offer`, url, businessFunction: o.transactionKind === "rent" ? "http://purl.org/goodrelations/v1#LeaseOut" : "http://purl.org/goodrelations/v1#Sell",
      availability: "https://schema.org/InStock", ...(o.price ? { price: o.price, priceCurrency: o.currency } : {}),
      ...(offeredBy ? { offeredBy: { "@id": offeredBy } } : {}),
    },
  };
  const breadcrumb = { "@type": "BreadcrumbList", "@id": `${url}#breadcrumb`, itemListElement: offerBreadcrumbItems(o).map((crumb, index) => (
    { "@type": "ListItem", position: index + 1, name: crumb.name, item: `${OFFER_SITE}${crumb.path}` }
  )) };
  return [listing, ...(agency ? [agency] : []), ...(person ? [person] : []), breadcrumb];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export function offerSitemapPageUrl(page: number) { return `${OFFER_SITE}/sitemap-oferte.xml${page > 1 ? `?pagina=${page}` : ""}`; }
export function offerSitemapPages(total: number) { return Math.max(1, Math.ceil(total / OFFER_SITEMAP_PAGE_SIZE)); }
export function buildOfferSitemapXml(rows: { slug: string; lastmod: string | null }[]) {
  const urls = rows.map(r => `  <url><loc>${esc(offerAbsoluteUrl(r.slug))}</loc>${r.lastmod ? `<lastmod>${new Date(r.lastmod).toISOString()}</lastmod>` : ""}</url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}
export function buildRootSitemapIndexXml(offerTotal: number) {
  const locs = [`${OFFER_SITE}/sitemap-pages.xml`, `${OFFER_SITE}/sitemap-blog.xml`, `${OFFER_SITE}/sitemap-agentii.xml`, ...Array.from({ length: offerSitemapPages(offerTotal) }, (_, i) => offerSitemapPageUrl(i + 1))];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${locs.map(l => `  <sitemap><loc>${esc(l)}</loc></sitemap>`).join("\n")}\n</sitemapindex>\n`;
}
export function isLovablePublishedHostname(hostname: string) {
  return hostname.toLowerCase() === new URL(LOVABLE_PUBLISHED_SITE).hostname;
}
/** Search Console URL-prefix verification requires a sitemap on the exact published origin. */
export function buildLovablePublishedSitemapXml() {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${LOVABLE_PUBLISHED_SITE}/</loc></url>\n</urlset>\n`;
}
