import { createFileRoute } from "@tanstack/react-router";
import { faqPageJsonLd } from "@/components/marketing/FaqSection";
import { Block, EndBand, MoreLinks, PageHero, PublicPage, Questions } from "@/components/marketing/PageParts";
import { PageCover } from "@/components/marketing/Cover";
import { heroParts } from "@/lib/marketing/answer-content";
import { PAGE_COVERS } from "@/lib/marketing/page-covers";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { publicHead } from "@/components/marketing/public-head";
import { ComparisonLink } from "@/components/marketing/ComparisonLink";
import { COMPARISON_HUB as P } from "@/lib/marketing/comparison-content";

export const Route = createFileRoute("/comparatie/")({
  head: () => publicHead({
    path: P.path, title: P.seoTitle, description: P.description,
    jsonLd: [...pageJsonLd({ path: P.path, name: P.title, description: P.description }), faqPageJsonLd(P.faq)],
  }),
  component: ComparisonHub,
});

function ComparisonHub() {
  return (
    <PublicPage>
      <PageHero path={P.path} title={P.title} text={P.intro} cover={<PageCover cover={PAGE_COVERS[P.path]!} />} />
      <Block title="Lista de verificare" text={heroParts(P.path, P.intro).rest.join(" ")}>
        <ol className="sp-cards sp-cards--num">
          {P.checklist.map((c) => (
            <li key={c.title}>
              <h3>{c.title}</h3>
              <p>{c.text}</p>
              <p className="sp-cards__in">În Habitoo: {c.habitoo}{" "}<ComparisonLink to={c.to} className="sp-link">{c.linkLabel}</ComparisonLink></p>
            </li>
          ))}
        </ol>
      </Block>
      <Questions items={P.faq} />
      <MoreLinks title="Continuă cu" links={[{ label: "Calculator: preț pe agenție vs pe agent", href: "/comparatie/cost-crm-pe-agentie-vs-pe-agent" }, { label: "Cum treci la Habitoo", href: "/alternative" }]} />
      <EndBand title="Verifică lista pe date reale." text="Creează agenția, importă proprietățile și testează 90 de zile gratuit, fără card bancar." />
    </PublicPage>
  );
}
