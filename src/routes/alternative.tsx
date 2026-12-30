import { createFileRoute } from "@tanstack/react-router";
import { faqPageJsonLd } from "@/components/marketing/FaqSection";
import { Block, EndBand, Lines, MoreLinks, PageHero, PublicPage, Questions } from "@/components/marketing/PageParts";
import { PageCover } from "@/components/marketing/Cover";
import { heroParts } from "@/lib/marketing/answer-content";
import { PAGE_COVERS } from "@/lib/marketing/page-covers";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { publicHead } from "@/components/marketing/public-head";
import { ComparisonLink } from "@/components/marketing/ComparisonLink";
import { ALTERNATIVE_PAGE as P } from "@/lib/marketing/comparison-content";

export const Route = createFileRoute("/alternative")({
  head: () => publicHead({
    path: P.path, title: P.seoTitle, description: P.description,
    jsonLd: [...pageJsonLd({ path: P.path, name: P.title, description: P.description }), faqPageJsonLd(P.faq)],
  }),
  component: AlternativePage,
});

function AlternativePage() {
  return (
    <PublicPage>
      <PageHero path={P.path} title={P.title} text={P.intro} cover={<PageCover cover={PAGE_COVERS[P.path]!} />} />
      <Block title="Pașii mutării" text={heroParts(P.path, P.intro).rest.join(" ")}>
        <ol className="sp-cards">
          {P.steps.map((s) => (
            <li key={s.title}>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
              <ComparisonLink to={s.to} className="sp-link">{s.linkLabel}</ComparisonLink>
            </li>
          ))}
        </ol>
      </Block>
      <Lines title="Ce se păstrează" items={P.kept} />
      <Lines title="Ce trebuie verificat" items={P.check} />
      <Questions items={P.faq} />
      <MoreLinks title="Continuă cu" links={[{ label: "Cum alegi un CRM imobiliar", href: "/comparatie" }, { label: "Calculator de cost", href: "/comparatie/cost-crm-pe-agentie-vs-pe-agent" }]} />
      <EndBand title="Mută-ți agenția în Habitoo." text="Importă proprietățile, invită echipa și testează 90 de zile gratuit, fără card bancar." />
    </PublicPage>
  );
}
