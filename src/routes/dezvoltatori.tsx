import { createFileRoute } from "@tanstack/react-router";
import { PublicLayout } from "@/components/marketing/PublicLayout";
import { DeveloperDocumentation } from "@/components/marketing/DeveloperDocumentation";
import { publicHead } from "@/components/marketing/public-head";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { developerFaq } from "@/components/marketing/developer-faq";
import { faqPageJsonLd } from "@/components/marketing/FaqSection";
import { PageCover } from "@/components/marketing/Cover";
import { PageHero, Questions } from "@/components/marketing/PageParts";
import { PAGE_COVERS } from "@/lib/marketing/page-covers";

export const Route = createFileRoute("/dezvoltatori")({
  head: () => {
    return publicHead({path: "/dezvoltatori", title: "Integrări Habitoo: Partner API și feed pentru site-ul agenției", description: DESCRIPTION, jsonLd: [...pageJsonLd({ path: "/dezvoltatori", name: "Documentație Partner API și feed", description: "Integrarea portalurilor și a site-ului agenției cu Habitoo CRM." }), faqPageJsonLd(developerFaq)]});
  },
  component: DeveloperPage,
});
const DESCRIPTION = "Partner API pentru portaluri și feed pentru site-ul propriu al agenției. Află de unde generezi tokenul în Habitoo, cum îl folosești și cum verifici accesul.";

function DeveloperPage() {
  return (
    <PublicLayout footerDescription="API pentru portaluri imobiliare: anunțuri, agenți, fotografii și actualizări din Habitoo.">
      <div className="sp-page">
        <PageHero path="/dezvoltatori" title="Documentație Partner API și feed" text={DESCRIPTION} actions={null} cover={<PageCover cover={PAGE_COVERS["/dezvoltatori"]!} />} />
      </div>
      {/* Documentația își păstrează așezarea ei (cuprins, file, exemple de cod); cadrul îi dă culorile și fontul. */}
      <div className="sp-docs"><DeveloperDocumentation /></div>
      <div className="sp-page">
        <Questions items={developerFaq} title="Întrebări despre Partner API și feed" />
      </div>
    </PublicLayout>
  );
}
