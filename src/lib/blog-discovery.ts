import { featurePaths } from "@/lib/marketing/feature-pages";
import { DYNAMIC_INTEGRATION_PAGES, INTEGRATION_PAGES, joinNames, publicNonPortalNames, publicPortalListText, type IntegrationPage } from "@/lib/portals/integration-pages";
import type { BlogStatus } from "@/lib/blog";
import { PLAN_KEYS, PLAN_LABELS, PLAN_PRICES, PLAN_VAT_NOTE, planAgentLimitLabel } from "@/lib/marketing/public-plans";
import { marketSourceName } from "@/lib/market/sources";
import { SITE_NAME, LEGAL_NAME, COMPANY_TAX_ID, COMPANY_REGISTER_ID, FACEBOOK_URL, GOOGLE_PROFILE_URL } from "@/components/marketing/public-identity";
import { ANDROID_APP_URL } from "@/components/marketing/mobile-app-content";
import { CONTACT_EMAIL, CONTACT_PHONE_DISPLAY } from "@/components/marketing/structured-data";
import { contentModified, CONTENT_MODIFIED } from "@/lib/marketing/content-revisions";
import { publicPagePhotos } from "@/components/marketing/public-page-photos";
import { blogCoverUrl } from "@/lib/blog";
import type { PublicPartner } from "@/lib/public-partners";

export const BLOG_SITE_URL = "https://www.habitoo.ro";

export type DiscoverableBlogPost = {
  slug: string;
  title: string;
  excerpt: string;
  status: BlogStatus;
  published_at: string | null;
  updated_at: string;
  cover_image_url?: string | null;
};

export function selectDiscoverablePosts(posts: DiscoverableBlogPost[], now = new Date()) {
  const cutoff = now.getTime();
  return posts.filter((post) =>
    post.status === "published" &&
    post.published_at !== null &&
    new Date(post.published_at).getTime() <= cutoff,
  );
}

export function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Data ultimei modificări reale a fiecărei pagini (conținutul paginii, nu build-ul).
 * Actualizează valoarea când schimbi conținutul paginii respective.
 * `/blog` folosește data celui mai recent articol modificat.
 */
export const PAGE_LASTMOD = CONTENT_MODIFIED;

const publicPages = ["/", "/functionalitati", "/anunturi-proprietari", "/analiza-comparativa-de-piata", "/colaborare-intre-agentii", "/comisioane-agenti-imobiliari", "/import-proprietati", "/preturi", "/despre", "/contact", "/integrari", "/extensie-chrome", "/aplicatie-mobila", "/dezvoltatori", "/intrebari-frecvente", "/dictionar-imobiliar", "/comparatie", "/comparatie/cost-crm-pe-agentie-vs-pe-agent", "/alternative", "/blog", "/termeni", "/politica-de-confidentialitate"];

const featurePagePaths = featurePaths();
/** Paginile portalurilor din SuperAdmin vin la rulare (doar active și publice); implicit cele scrise în cod. */
const integrationPathsFor = (dynamic: IntegrationPage[] = DYNAMIC_INTEGRATION_PAGES) => [...INTEGRATION_PAGES, ...dynamic].map((p) => `/integrari/${p.slug}`);

const PAGE_IMAGES: Record<string, string> = {
  "/functionalitati": publicPagePhotos.features.src, "/preturi": publicPagePhotos.pricing.src,
  "/analiza-comparativa-de-piata": publicPagePhotos.acp.src, "/despre": publicPagePhotos.about.src,
  "/contact": publicPagePhotos.contact.src, "/blog": publicPagePhotos.blog.src,
  "/comisioane-agenti-imobiliari": publicPagePhotos.commissions.src, "/import-proprietati": publicPagePhotos.propertyImport.src,
};
function urlXml(path: string, lastmod: string | null, image?: string | null) {
  const imageUrl = image ? new URL(image, BLOG_SITE_URL).href : null;
  return `  <url>\n    <loc>${escapeXml(`${BLOG_SITE_URL}${path}`)}</loc>${lastmod ? `\n    <lastmod>${escapeXml(lastmod)}</lastmod>` : ""}${imageUrl ? `\n    <image:image><image:loc>${escapeXml(imageUrl)}</image:loc></image:image>` : ""}\n  </url>`;
}
const URLSET = '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">';

function latestPostDate(posts: DiscoverableBlogPost[], now: Date) {
  const times = selectDiscoverablePosts(posts, now).map((p) => new Date(p.updated_at).getTime());
  return times.length ? new Date(Math.max(...times)).toISOString() : null;
}

export function buildStaticSitemapXml(hasPartners = false, posts: DiscoverableBlogPost[] = [], now = new Date(), _partners: PublicPartner[] = [], dynamicPages?: IntegrationPage[]) {
  // Agency profiles are listed only in sitemap-agentii.xml (indexable ones); listing them here duplicated them and added noindex pages.
  const pages = [...publicPages, ...(hasPartners ? ["/agentii"] : []), ...featurePagePaths, ...integrationPathsFor(dynamicPages)];
  const urls = pages.map((path) =>
    urlXml(path, path === "/blog" ? latestPostDate(posts, now) : (contentModified(path) ?? null), PAGE_IMAGES[path]),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n${URLSET}\n${urls.join("\n")}\n</urlset>\n`;
}

export function buildBlogSitemapXml(posts: DiscoverableBlogPost[], now = new Date()) {
  const urls = selectDiscoverablePosts(posts, now).map((post) =>
    urlXml(`/blog/${post.slug}`, new Date(post.updated_at).toISOString(), blogCoverUrl(post.cover_image_url ?? null)),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n${URLSET}\n${urls.join("\n")}\n</urlset>\n`;
}

export function buildSitemapIndexXml() {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <sitemap><loc>${BLOG_SITE_URL}/sitemap-pages.xml</loc></sitemap>\n  <sitemap><loc>${BLOG_SITE_URL}/sitemap-blog.xml</loc></sitemap>\n</sitemapindex>\n`;
}

export function buildSitemapXml(posts: DiscoverableBlogPost[], now = new Date(), hasPartners = false, partners: PublicPartner[] = []) {
  const articles = selectDiscoverablePosts(posts, now);
  if (articles.length > 500) return buildSitemapIndexXml();
  const staticXml = buildStaticSitemapXml(hasPartners, posts, now, partners).replace(/^<\?xml[^>]+>\n|<urlset[^>]+>\n|\n<\/urlset>\n$/g, "");
  const blogXml = buildBlogSitemapXml(articles, now).replace(/^<\?xml[^>]+>\n|<urlset[^>]+>\n|\n<\/urlset>\n$/g, "");
  return `<?xml version="1.0" encoding="UTF-8"?>\n${URLSET}\n${staticXml}${blogXml ? `\n${blogXml}` : ""}\n</urlset>\n`;
}

export type LlmsStatistics = {
  owner_sources: { source: string; count: number }[];
  market_active: number;
};

export function buildLlmsTxt(posts: DiscoverableBlogPost[], now: Date, hasPartners: boolean, statistics: LlmsStatistics | null, dynamicPages: IntegrationPage[] = DYNAMIC_INTEGRATION_PAGES) {
  const articles = selectDiscoverablePosts(posts, now);
  const blogLines = articles.length
    ? articles.map((post) => `- [${post.title}](${BLOG_SITE_URL}/blog/${post.slug}): ${post.excerpt.replace(/\s+/g, " ").trim()}`).join("\n")
    : "- Nu există încă articole publicate.";
  const sources = (statistics?.owner_sources ?? []).filter((row) => row.count > 0 && row.source !== "facebook");
  const total = sources.reduce((sum, row) => sum + row.count, 0);
  const today = new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Bucharest" }).format(now);
  const otherPages = publicNonPortalNames();
  const portalLinks = [...INTEGRATION_PAGES, ...dynamicPages].map((page) => `- [Integrare ${page.name}](${BLOG_SITE_URL}/integrari/${page.slug}): ${page.description}`).join("\n");
  const prices = PLAN_KEYS.map((key) => {
    const price = PLAN_PRICES[key];
    const discount = Math.round((1 - price.annualMonthly / price.monthly) * 100);
    return `- ${PLAN_LABELS[key]}: ${price.monthly} € ${PLAN_VAT_NOTE}/lună, ${planAgentLimitLabel(key)}; plata anuală: ${price.annualMonthly * 12} €/an ${PLAN_VAT_NOTE} (${price.annualMonthly} € ${PLAN_VAT_NOTE}/lună echivalent), reducere ${discount}%.`;
  }).join("\n");
  return `# ${SITE_NAME}
> Habitoo CRM este un CRM imobiliar cu AI, în limba română, pentru agențiile și agenții imobiliari din România. Reunește proprietățile, clienții, cererile, lead-urile și echipa, publică anunțurile pe portalurile imobiliare și adună anunțurile de la proprietari din mai multe portaluri.

## Pagini principale
- [Conținut public complet în Markdown](${BLOG_SITE_URL}/llms-full.txt): Pagini principale, prețuri, funcționalități, integrări și întrebări frecvente.
- [Habitoo CRM — prima pagină](${BLOG_SITE_URL}/): CRM imobiliar pentru agențiile din România.
- [Funcționalități Habitoo CRM](${BLOG_SITE_URL}/functionalitati): Proprietăți, clienți, cereri, lead-uri și activitatea echipei.
- [CRM pentru ansambluri rezidențiale și dezvoltatori](${BLOG_SITE_URL}/functionalitati/ansambluri-rezidentiale): Fișa ansamblului, unități alocate ca copii noi, investiții pe Storia și portaluri alese pe ansamblu.
- [Anunțuri de la proprietari pentru agenții imobiliare](${BLOG_SITE_URL}/anunturi-proprietari): Surse, cifre live, filtre pe zone și import în portofoliu cu acordul proprietarului.
- [Analiză comparativă de piață pentru agenții](${BLOG_SITE_URL}/analiza-comparativa-de-piata): Oferte reale, scor de similaritate, ajustări explicate, interval de preț și raport PDF pentru client.
- [Colaborare între agenții imobiliare](${BLOG_SITE_URL}/colaborare-intre-agentii): Proprietăți oferite partenerilor cu comision stabilit de agenție, propuneri de clienți și discuții private, fără expunerea proprietarului.
- [Evidența comisioanelor pentru agenții imobiliare](${BLOG_SITE_URL}/comisioane-agenti-imobiliari): Comisionul agenției și suma agentului pe fiecare tranzacție, stare, rapoarte, curs BNR din ziua tranzacției și export Excel, CSV sau PDF.
- [Import proprietăți din alt CRM](${BLOG_SITE_URL}/import-proprietati): Import din IMMOFLUX cu fotografii și caracteristici și import din Anunțuri particulari cu acordul proprietarului, fără dubluri și fără publicare automată.
- [Aplicația Habitoo pentru Android](${BLOG_SITE_URL}/aplicatie-mobila): Programul zilei, lead-uri, clienți și proprietăți pe telefon, cu același cont ca pe site; se descarcă din Google Play.
- [Prețuri și planuri de acces](${BLOG_SITE_URL}/preturi): Basic, Pro și Unlimited, abonamente lunare și anuale.
- [Cum alegi un CRM imobiliar: ghid și listă de verificare](${BLOG_SITE_URL}/comparatie): 12 criterii de verificare, fiecare cu răspunsul Habitoo.
- [Cost CRM: preț pe agenție vs preț pe agent](${BLOG_SITE_URL}/comparatie/cost-crm-pe-agentie-vs-pe-agent): Calculator care compară costul actual pe agent cu planul Habitoo potrivit, lunar și anual.
- [Schimbi CRM-ul imobiliar? Cum treci la Habitoo](${BLOG_SITE_URL}/alternative): Import cu poze, invitarea echipei, activarea portalurilor și perioada de probă.
- [Integrări și publicare pe portaluri](${BLOG_SITE_URL}/integrari): Portalurile și serviciile conectate la Habitoo.
${portalLinks}
- [Întrebări frecvente despre Habitoo CRM](${BLOG_SITE_URL}/intrebari-frecvente): Răspunsuri despre acces, funcționalități și abonamente.
- [Dicționar imobiliar](${BLOG_SITE_URL}/dictionar-imobiliar): Termenii folosiți într-o agenție imobiliară, explicați pe scurt, în ordine alfabetică.
- [Despre Habitoo CRM](${BLOG_SITE_URL}/despre): Platforma și compania operatoare.
- [Contact și asistență Habitoo](${BLOG_SITE_URL}/contact): Date de contact și solicitări.
- [Blog imobiliar Habitoo](${BLOG_SITE_URL}/blog): Articole pentru agenții și agenții imobiliari.
${hasPartners ? `- [Agenții partenere Habitoo](${BLOG_SITE_URL}/agentii): Agențiile imobiliare partenere din România.\n` : ""}
## Ce face Habitoo
- Proprietăți: fișă completă, galerie foto, statusuri, vizionări programate
- Clienți, cereri și lead-uri, cu pipeline în 9 etape
- Potrivire automată între cereri și proprietăți, cu scor și motive
- Publicare pe ${publicPortalListText(dynamicPages.map((page) => page.definition))}${otherPages.length ? `; separat, ${joinNames(otherPages)}` : ""}
- Ansambluri rezidențiale: unități, investiții pe Storia și portaluri alese pe ansamblu
- WhatsApp: conversațiile cu clienții, în același loc
- Anunțuri de la proprietari: adunate automat din Storia, OLX, Romimo, Imoradar24 și Anuntul.ro, cu filtre pe județ, oraș și zone; importul în portofoliu se face doar după confirmarea acordului proprietarului
- Analiză comparativă de piață (ACP) din ofertele active
- Funcții AI: Habi – asistentul AI (întrebări despre clienți, cereri, lead-uri și priorități), AI Marketing (titluri, descrieri și postări pentru anunțuri), Studio AI (îmbunătățirea pozelor, video din poză, imagini de marketing), voce AI în română pentru videoclipuri, comentariu AI în analiza comparativă de preț și citirea automată a actelor de identitate în contracte; AI-ul propune, agentul aprobă
- Colaborare între agenții (de tip MLS), cu comision stabilit
- Contracte digitale cu semnătură
- Comisioane: agentul își vede comisioanele, adminul toată agenția, cu rapoarte, comparații și export
- Calendar, activități, obiective, rapoarte, roluri și jurnal de audit
- Aplicație pentru Android, disponibilă în Google Play (${ANDROID_APP_URL}): programul zilei, lead-uri, clienți și proprietăți, cu poze și publicare pe portaluri din telefon; se folosește cu același cont ca pe site

${statistics ? `## Cifre (generate automat)
- La ${today}, Habitoo avea ${total} anunțuri active de la proprietari, din ${sources.length} surse: ${sources.map((row) => `${marketSourceName(row.source)} (${row.count})`).join(", ") || "niciuna"}.
- ${statistics.market_active} oferte de piață active folosite în analizele comparative.
` : ""}
## Ce nu face Habitoo
- Nu are încă aplicație pentru iPhone (este în pregătire); în browser funcționează pe telefon, tabletă și calculator.
- Analiza comparativă folosește prețurile cerute în anunțuri, nu prețurile de tranzacție.
- La majoritatea anunțurilor de la proprietari nu se afișează telefonul.
- Anunțurile de la proprietari care nu mai sunt actualizate dispar după 60 de zile.
- Importul unui anunț în portofoliu nu publică nimic automat.
- Integrarea Argus necesită abonamentul Argus propriu al agenției.

## Prețuri și acces
${prices}
- Perioadă gratuită de 90 de zile, fără card.

## Companie
- Brand: ${SITE_NAME}
- Operator: ${LEGAL_NAME}, CUI ${COMPANY_TAX_ID}, Registrul Comerțului ${COMPANY_REGISTER_ID}
- Sediu: Dudu, comuna Chiajna, județul Ilfov, România
- Contact: ${CONTACT_EMAIL}, ${CONTACT_PHONE_DISPLAY}
- Site: ${BLOG_SITE_URL}
- Facebook: ${FACEBOOK_URL}
- Google: ${GOOGLE_PROFILE_URL}
- Piață: România - agenții imobiliare și agenți imobiliari

## Blog
${blogLines}

## Descriere scurtă
- RO: Habitoo CRM este un CRM imobiliar pentru agențiile din România, cu proprietăți, clienți, cereri, lead-uri, potrivire automată, publicare pe portaluri, anunțuri de la proprietari și analiză comparativă de piață.
- EN: Habitoo CRM is a Romanian-language real estate CRM for agencies in Romania: properties, clients, requests, leads, automatic matching, multi-portal publishing, owner listings and comparative market analysis.
`;
}

export function buildRssXml(posts: DiscoverableBlogPost[], now = new Date()) {
  const articles = selectDiscoverablePosts(posts, now).slice(0, 20);
  const items = articles.map((post) => {
    const link = `${BLOG_SITE_URL}/blog/${post.slug}`;
    return `    <item>\n      <title>${escapeXml(post.title)}</title>\n      <link>${escapeXml(link)}</link>\n      <guid isPermaLink="true">${escapeXml(link)}</guid>\n      <pubDate>${new Date(post.published_at ?? post.updated_at).toUTCString()}</pubDate>\n      <description>${escapeXml(post.excerpt)}</description>\n    </item>`;
  });
  const newest = articles.map((post) => new Date(post.published_at ?? post.updated_at).getTime()).filter(Number.isFinite).sort((a, b) => b - a)[0];
  const lastBuild = newest === undefined ? "" : `<lastBuildDate>${new Date(newest).toUTCString()}</lastBuildDate>\n    `;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n  <channel>\n    <title>Blog Habitoo</title>\n    <link>${BLOG_SITE_URL}/blog</link>\n    <description>Sfaturi practice pentru agenții imobiliare.</description>\n    <language>ro-RO</language>\n    <atom:link href="${BLOG_SITE_URL}/blog/rss.xml" rel="self" type="application/rss+xml" />\n    ${lastBuild}${items.join("\n") }\n  </channel>\n</rss>\n`;
}