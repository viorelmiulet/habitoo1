import { PageCover } from "@/components/marketing/Cover";
import { Benefits, EndBand, MoreLinks, PageHero, Prose, PublicPage, Questions, Steps } from "@/components/marketing/PageParts";
import { introBelowAnswer } from "@/lib/marketing/answer-content";
import { featureEntryByKey, featurePageBySlug, type FeaturePage } from "@/lib/marketing/feature-pages";
import { BENEFIT_GLYPHS, PAGE_COVERS } from "@/lib/marketing/page-covers";
import { integrationPageBySlug, withPublicLeadPortals, withPublicPortalCount } from "@/lib/portals/integration-pages";
import type { PortalDefinition } from "@/lib/portals/registry";

function related(slug: string): { label: string; href: string } | null {
  const feature = featurePageBySlug(slug);
  if (feature) return { label: feature.name, href: `/functionalitati/${feature.slug}` };
  const entry = featureEntryByKey(slug);
  if (entry) return { label: entry.name, href: entry.hash ? `${entry.to}#${entry.hash}` : entry.to };
  const integration = integrationPageBySlug(slug);
  if (integration) return { label: `Integrare ${integration.name}`, href: `/integrari/${integration.slug}` };
  return null;
}

/** Legăturile „Vezi și” ale unei pagini de funcție: cele alese de pagină, apoi modulele de bază, fără dubluri. */
export function featureRelatedLinks(page: FeaturePage): { label: string; href: string }[] {
  return [...page.related, "proprietati", "contacte", "cereri", "potriviri-automate"]
    .map(related)
    .filter((link): link is { label: string; href: string } => !!link && link.href !== `/functionalitati/${page.slug}`)
    .filter((link, index, all) => all.findIndex((other) => other.href === link.href) === index)
    .slice(0, 4);
}

/** Pagina unei funcții, după vederea `fn` din `docs/model-site.html`. */
export function FeaturePageView({ page, dynamic = [] }: { page: FeaturePage; dynamic?: PortalDefinition[] }) {
  const path = `/functionalitati/${page.slug}`;
  const t = (text: string) => withPublicLeadPortals(withPublicPortalCount(text, dynamic), dynamic);
  const cover = PAGE_COVERS[path] ?? PAGE_COVERS["/functionalitati"]!;
  const glyphs = BENEFIT_GLYPHS[page.slug] ?? [];
  return (
    <PublicPage>
      <PageHero
        path={path}
        crumbs={[{ label: "Acasă", to: "/" }, { label: "Funcționalități", to: "/functionalitati" }, { label: page.name }]}
        title={page.h1}
        cover={<PageCover cover={cover} />}
      />
      <Benefits items={page.benefits.map((benefit, index) => ({ glyph: glyphs[index] ?? cover.glyph, title: benefit.title, text: t(benefit.text) }))} />
      <Steps glyph={cover.glyph} items={page.steps.map((step) => ({ title: step.title, text: t(step.text) }))} />
      <Prose title="Pe larg" paragraphs={introBelowAnswer(path, page.intro).map(t)} />
      <Questions title={`Întrebări despre ${page.name}`} items={page.faq} />
      <MoreLinks links={featureRelatedLinks(page)} />
      <EndBand />
    </PublicPage>
  );
}
