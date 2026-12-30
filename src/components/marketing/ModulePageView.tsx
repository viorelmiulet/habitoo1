import type { ReactNode } from "react";
import { PageCover } from "@/components/marketing/Cover";
import type { FaqItem } from "@/components/marketing/FaqSection";
import { Benefits, EndBand, Lines, MoreLinks, PageHero, Prose, PublicPage, Questions, Steps, type Benefit } from "@/components/marketing/PageParts";
import { heroParts } from "@/lib/marketing/answer-content";
import { PAGE_COVERS, PAGE_STEPS } from "@/lib/marketing/page-covers";

/**
 * O pagină de funcție cu adresă proprie (Anunțuri de la proprietari, ACP, Colaborare, Comisioane, Import),
 * după vederea `fn` din `docs/model-site.html`: drum, titlu, cel mult două propoziții, copertă, „Ce câștigi”,
 * „Cum lucrezi”, textul pe larg (cu restul răspunsului scurt), „Ce nu face” și întrebările. Textele vin din sursele paginii.
 */
export function ModulePageView({ path, name, title, lead, benefits, benefitsExtra, steps, more, limitsTitle, limits, faq, links, children }: {
  path: string;
  name: string;
  title: string;
  /** Paragraful de sub titlul vechi; rămâne pe pagină, la „Pe larg”. */
  lead: string;
  benefits: Benefit[];
  benefitsExtra?: ReactNode;
  steps?: readonly { title: string; text: string }[];
  /** Alte paragrafe pentru „Pe larg”. */
  more?: readonly string[];
  limitsTitle: string;
  limits: readonly string[];
  faq: readonly FaqItem[];
  links: readonly { label: string; href: string }[];
  /** Conținut propriu paginii (o demonstrație), între pași și textul pe larg. */
  children?: ReactNode;
}) {
  const cover = PAGE_COVERS[path]!;
  const shownSteps = steps ?? PAGE_STEPS[path];
  return (
    <PublicPage>
      <PageHero
        path={path}
        crumbs={[{ label: "Acasă", to: "/" }, { label: "Funcționalități", to: "/functionalitati" }, { label: name }]}
        title={title}
        cover={<PageCover cover={cover} />}
      />
      <Benefits items={benefits}>{benefitsExtra}</Benefits>
      {shownSteps ? <Steps glyph={cover.glyph} items={shownSteps} /> : null}
      {children}
      <Prose title="Pe larg" paragraphs={[...heroParts(path).rest, lead, ...(more ?? [])]} />
      <Lines title={limitsTitle} items={limits} />
      <Questions items={faq} />
      <MoreLinks title="Continuă cu" links={links} />
      <EndBand />
    </PublicPage>
  );
}
