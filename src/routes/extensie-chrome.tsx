import { createFileRoute, Link } from "@tanstack/react-router";
import { PageCover } from "@/components/marketing/Cover";
import { Benefits, EndBand, MoreLinks, PageHero, Prose, PublicPage, Questions, Steps } from "@/components/marketing/PageParts";
import { publicHead, SITE_URL } from "@/components/marketing/public-head";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { faqPageJsonLd } from "@/components/marketing/FaqSection";
import { heroParts } from "@/lib/marketing/answer-content";
import { PAGE_COVERS } from "@/lib/marketing/page-covers";
import {
  CHROME_EXTENSION_DESCRIPTION, CHROME_EXTENSION_META_TITLE, CHROME_EXTENSION_PATH, CHROME_EXTENSION_TITLE,
  chromeInstallButton, extensionFaq, extensionSites, extensionSteps,
} from "@/components/marketing/chrome-extension-content";

export const Route = createFileRoute("/extensie-chrome")({
  head: () => publicHead({
    path: CHROME_EXTENSION_PATH,
    title: CHROME_EXTENSION_META_TITLE,
    description: CHROME_EXTENSION_DESCRIPTION,
    jsonLd: [
      ...pageJsonLd({ path: CHROME_EXTENSION_PATH, name: CHROME_EXTENSION_TITLE, description: CHROME_EXTENSION_DESCRIPTION }),
      { ...faqPageJsonLd(extensionFaq), "@id": `${SITE_URL}${CHROME_EXTENSION_PATH}#faq`, isPartOf: { "@id": `${SITE_URL}${CHROME_EXTENSION_PATH}#webpage` } },
    ],
  }),
  component: ChromeExtensionPage,
});

function InstallButton() {
  const b = chromeInstallButton();
  if (b.disabled) return <button type="button" className="sp-gh" disabled aria-disabled="true">{b.label}</button>;
  return <a href={b.href} target="_blank" rel="noopener noreferrer" className="sp-gb">{b.label}</a>;
}

const SITES_TEXT = `Pe aceste portaluri butonul Habitoo apare direct în pagina anunțului: ${extensionSites.join(", ")} și multe alte site-uri, cu formular precompletat.`;
const FACEBOOK_TEXT = "Extensia îți arată anunțurile tale active din Habitoo, cu text și poze gata pregătite. La final apar numele, telefonul și WhatsApp-ul tău din profil, nu ale agenției. Tu apeși „Postează”, iar Habitoo notează în fișa anunțului grupul și data, ca să nu postezi de două ori în același grup.";

function ChromeExtensionPage() {
  const cover = PAGE_COVERS[CHROME_EXTENSION_PATH]!;
  return (
    <PublicPage>
      <PageHero
        path={CHROME_EXTENSION_PATH}
        crumbs={[{ label: "Acasă", to: "/" }, { label: "Funcționalități", to: "/functionalitati" }, { label: "Extensia Chrome" }]}
        title={CHROME_EXTENSION_TITLE}
        actions={<><InstallButton /><Link to="/contact" search={{ interes: "demo" }} className="sp-gh">Solicită o demonstrație</Link></>}
        cover={<PageCover cover={cover} />}
      />
      <Benefits
        items={[
          { glyph: "ext", title: "Unde apare butonul de import", text: SITES_TEXT },
          { glyph: "meg", title: "Postează în grupuri Facebook cu datele tale de contact", text: FACEBOOK_TEXT },
        ]}
      />
      <Steps glyph={cover.glyph} items={extensionSteps} />
      <Prose title="Pe larg" paragraphs={[...heroParts(CHROME_EXTENSION_PATH).rest, CHROME_EXTENSION_DESCRIPTION, "Ce date folosește extensia și cum le protejăm:"]}>
        <p><Link to="/politica-de-confidentialitate" hash="extensie-chrome" className="sp-link">Politica de confidențialitate a extensiei</Link></p>
      </Prose>
      <Questions items={extensionFaq} />
      <MoreLinks title="Continuă cu" links={[{ href: "/import-proprietati", label: "Import proprietăți" }, { href: "/anunturi-proprietari", label: "Anunțuri de la proprietari" }, { href: "/functionalitati", label: "Funcționalități" }]} />
      <EndBand />
    </PublicPage>
  );
}
