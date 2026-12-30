import { PortalLogoStack } from "@/components/app/PortalLogo";
import { PageCover } from "@/components/marketing/Cover";
import { EndBand, Lines, MoreLinks, PageHero, Prose, PublicPage, Questions, Split, Steps } from "@/components/marketing/PageParts";
import { PortalActivationDemo } from "@/components/marketing/PortalActivationDemo";
import { introBelowAnswer } from "@/lib/marketing/answer-content";
import { PORTAL_GROUPS, type PageCover as PageCoverData } from "@/lib/marketing/page-covers";
import { RELATED_CTA_TEXT, type IntegrationPage } from "@/lib/portals/integration-pages";
import { dailyWorkTitles, portalGroup } from "@/lib/portals/portal-group";

/** Coperta unui portal: culoarea grupului lui, iar pe cardul alb numele și logoul folosit deja pe site. */
export function portalCover(page: IntegrationPage): PageCoverData {
  const group = PORTAL_GROUPS[portalGroup(page)];
  return {
    glyph: group.glyph,
    label: `Exemplu: ${page.name} în Habitoo, ${group.title.toLowerCase()}.`,
    first: { title: page.name, note: group.title, rows: [group.first] },
    second: { rows: [group.second] },
  };
}

/** Pagina unui portal, după vederea `int` din `docs/model-site.html`. Tot ce ține de portal rămâne pe pagină. */
export function IntegrationPageView({ page, logoUrl, related }: { page: IntegrationPage; logoUrl: string | null; related: readonly { slug: string; name: string }[] }) {
  const path = `/integrari/${page.slug}`;
  const cover = portalCover(page);
  const logo = (size: number) => logoUrl
    ? <img src={logoUrl} alt="" width={size * 3} height={size} className="sp-cvlogo__img" />
    : <PortalLogoStack portalId={page.portalId} name={page.name} size={size} alt="" />;
  const links = [
    ...related.map((item) => ({ label: item.name, href: `/integrari/${item.slug}` })),
    ...(page.slug === "storia" ? [{ label: "Ansambluri rezidențiale", href: "/functionalitati/ansambluri-rezidentiale" }] : []),
    { label: "Gestiunea proprietăților", href: "/functionalitati/proprietati" },
    { label: "Toate integrările", href: "/integrari" },
    { label: "Funcționalități", href: "/functionalitati" },
  ];
  const titles = dailyWorkTitles(page);
  const rest = introBelowAnswer(path, page.intro);
  return (
    <PublicPage>
      <PageHero
        path={path}
        intro={page.intro}
        crumbs={[{ label: "Acasă", to: "/" }, { label: "Integrări", to: "/integrari" }, { label: page.name }]}
        title={`Integrare Habitoo CRM cu ${page.name}`}
        cover={<PageCover cover={cover} lead={<span className="sp-cvlogo">{logo(40)}</span>} />}
      >
        {page.announcement ? <p role="note" className="sp-note">{page.announcement}</p> : null}
      </PageHero>
      <Steps glyph={cover.glyph} items={page.dailyWork.map((text, index) => ({ title: titles[index] ?? `Pasul ${index + 1}`, text }))} />
      <Lines title="Ce poți face" items={page.canDo} />
      <Split title="Cum activezi">
        <PortalActivationDemo name={page.name} text={page.activationText} logo={<span className="ds-plate inline-flex size-10 items-center justify-center p-1">{logo(32)}</span>} />
      </Split>
      <Lines title="Bine de știut" items={page.notes} />
      {rest.length || page.website ? (
        <Prose title="Pe larg" paragraphs={rest}>
          {page.website ? (
            <p>
              Site oficial:{" "}
              <a href={page.website.href} target="_blank" rel="noopener" className="sp-link">{page.website.label}</a>
            </p>
          ) : null}
        </Prose>
      ) : null}
      <Questions items={page.faq} />
      <MoreLinks links={links} />
      <EndBand text={RELATED_CTA_TEXT} />
    </PublicPage>
  );
}
