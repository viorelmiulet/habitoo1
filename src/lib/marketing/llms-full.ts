import { FEATURE_PAGES } from "./feature-pages";
import { INTEGRATION_PAGES, DYNAMIC_INTEGRATION_PAGES, dynamicIntegrationPages, portalsLabel, publicPortalCount, withPublicPortalCount } from "@/lib/portals/integration-pages";
import type { PortalDefinition } from "@/lib/portals/registry";
import { PLAN_KEYS, PLAN_LABELS, PLAN_PRICES, PLAN_VAT_NOTE, planAgentLimitLabel } from "@/lib/marketing/public-plans";
import { contentModified } from "./content-revisions";
import type { LlmsStatistics } from "@/lib/blog-discovery";
import { ownerStatisticsText } from "@/components/marketing/owner-listings-content";
import { publicMarketText } from "@/components/marketing/acp-content";
import { publicFaqGroups } from "./public-faq";
import { homePortalsAnswer } from "@/components/marketing/home/home-content";
import { comparisonLlmsMarkdown } from "./comparison-content";
import { BLOG_ARTICLES_2026_11, BLOG_ARTICLES_REVISION, type SeedBlogArticle } from "./blog-articles-2026-11";
import { BLOG_ARTICLES_2026_12, BLOG_ARTICLES_2026_12_REVISION } from "./blog-articles-2026-12";
import { BLOG_SUMMARY_POINTS } from "./blog-summary-points";
import { GLOSSARY_PATH, GLOSSARY_TITLE, glossaryMarkdown } from "./glossary";

const documents = import.meta.glob<string>("./content/*.md", { query: "?raw", import: "default", eager: true });
const SITE = "https://www.habitoo.ro";
function faqMarkdown(items: { q: string; a: string }[]) {
  return items.map(item => `### ${item.q}\n\n${item.a}`).join("\n\n");
}
function section(path: string, title: string, body: string) {
  return `## ${title}\n\nSource: ${SITE}${path}\n${contentModified(path) ? `\nActualizat: ${contentModified(path)}\n` : ""}\n${body}`;
}
export function buildLlmsFullTxt(statistics: LlmsStatistics | null = null, observedAt = "2026-11-17T00:00:00Z", dynamic?: PortalDefinition[]) {
  const portals = portalsLabel(publicPortalCount(dynamic));
  const main = Object.entries(documents).map(([file, body]) => {
    const slug = file.split("/").pop()?.replace(/\.md$/, "") ?? "home";
    const statText = slug === "anunturi-proprietari" ? ownerStatisticsText(statistics, observedAt) : publicMarketText(statistics, observedAt);
    const text = slug === "intrebari-frecvente" ? publicFaqGroups(dynamic).map(group=>`### ${group.title}\n\n${faqMarkdown(group.faqs)}`).join("\n\n") : body.replaceAll("{{PUBLIC_STATISTICS}}", statText).replaceAll("{{PORTALS_LABEL}}", portals).replaceAll("{{HOME_PORTALS_ANSWER}}", homePortalsAnswer(dynamic));
    return section(slug === "home" ? "/" : `/${slug}`, slug === "home" ? "Habitoo CRM" : slug.replaceAll("-", " "), text);
  });
  const prices = PLAN_KEYS.map(key => `${PLAN_LABELS[key]}: ${PLAN_PRICES[key].monthly} € ${PLAN_VAT_NOTE}/lună; ${PLAN_PRICES[key].annualMonthly * 12} €/an ${PLAN_VAT_NOTE}; ${planAgentLimitLabel(key)}.`).join("\n\n");
  const features = FEATURE_PAGES.map(p => section(`/functionalitati/${p.slug}`, p.name, [p.h1, ...p.intro, "### Ce câștigi", ...p.benefits.map(b => `**${b.title}**\n\n${b.text}`), "### Cum funcționează", ...p.steps.map(s => `**${s.title}**\n\n${s.text}`), faqMarkdown(p.faq)].join("\n\n"))).map(text => dynamic ? withPublicPortalCount(text, dynamic) : text); // același număr ca pagina funcției
  const integrations = [...INTEGRATION_PAGES, ...(dynamic ? dynamicIntegrationPages(dynamic) : DYNAMIC_INTEGRATION_PAGES)].map(p => section(`/integrari/${p.slug}`, p.name, [...p.intro, p.whyHabitoo, "### Ce poți face", ...p.canDo, "### Cum lucrezi", ...p.dailyWork, "### Activare", p.activationText, ...p.notes, faqMarkdown(p.faq)].join("\n\n")));
  const blogSection = (revision: string) => (a: SeedBlogArticle) => `## ${a.title}\n\nSource: ${SITE}/blog/${a.slug}\n\nActualizat: ${revision}\n\n${a.excerpt}\n\n${blogSummaryMarkdown(a.slug)}${faqMarkdown(a.faq)}`;
  const blog = [...BLOG_ARTICLES_2026_11.map(blogSection(BLOG_ARTICLES_REVISION)), ...BLOG_ARTICLES_2026_12.map(blogSection(BLOG_ARTICLES_2026_12_REVISION))];
  return ["# Habitoo CRM — conținut public complet", "> CRM imobiliar în limba română, pentru agenții și agenți imobiliari din România.", ...main, section(GLOSSARY_PATH, GLOSSARY_TITLE, glossaryMarkdown()), `## Prețuri și planuri\n\n${prices}`, comparisonLlmsMarkdown(), "## Funcționalități", ...features, "## Integrări", ...integrations, "## Blog", ...blog].join("\n\n---\n\n") + "\n";
}
/** Punctele „Pe scurt” ale articolului, ca listă; nimic când articolul nu are puncte. */
function blogSummaryMarkdown(slug: string) { const points = BLOG_SUMMARY_POINTS[slug] ?? []; return points.length ? `Pe scurt:\n\n${points.map(point => `- ${point}`).join("\n")}\n\n` : ""; }
export function llmsFullResponse(statistics: LlmsStatistics | null = null, observedAt?: string, dynamic?: PortalDefinition[]) {
  return new Response(buildLlmsFullTxt(statistics, observedAt, dynamic), { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=600, stale-while-revalidate=86400" } });
}