import { PUBLIC_FAQ_GROUPS, publicFaqGroups, type PublicFaqGroup } from "@/lib/marketing/public-faq";
import { getPublicDynamicFeedPortals } from "@/lib/dynamic-feed-portals.functions";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PageCover } from "@/components/marketing/Cover";
import { EndBand, PageHero, PublicPage, Split } from "@/components/marketing/PageParts";
import { PAGE_COVERS } from "@/lib/marketing/page-covers";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { SITE_URL } from "@/components/marketing/public-identity";
import { publicHead } from "@/components/marketing/public-head";

const TITLE = "Întrebări frecvente despre CRM imobiliar | Habitoo CRM";
const DESCRIPTION =
  "Răspunsuri despre Habitoo CRM: publicarea pe portaluri, prețuri și perioada de probă, importul din alt CRM, ansambluri rezidențiale și activarea contului.";

export const FAQ_GROUPS: PublicFaqGroup[] = PUBLIC_FAQ_GROUPS;

/** FAQPage node built from the same list the page renders. */
export function faqPageNode(groups: PublicFaqGroup[] = PUBLIC_FAQ_GROUPS) {
  return {
    "@type": "FAQPage",
    "@id": `${SITE_URL}/intrebari-frecvente#faq`,
    isPartOf: { "@id": `${SITE_URL}/intrebari-frecvente#webpage` },
    mainEntity: groups.flatMap((g) => g.faqs).map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

export const Route = createFileRoute("/intrebari-frecvente")({
  loader: () => getPublicDynamicFeedPortals(),
  head: ({ loaderData }) =>
    publicHead({
      path: "/intrebari-frecvente",
      title: TITLE,
      description: DESCRIPTION,
      jsonLd: [
        ...pageJsonLd({ path: "/intrebari-frecvente", name: "Întrebări frecvente", description: DESCRIPTION }),
        faqPageNode(publicFaqGroups(loaderData ?? [])),
      ],
    }),
  component: FaqPage,
});

function FaqPage() {
  const groups = publicFaqGroups(Route.useLoaderData() ?? []);
  return (
    <PublicPage footerDescription="CRM imobiliar pentru agențiile din România, într-o singură platformă.">
      <PageHero
        path="/intrebari-frecvente"
        title="Întrebări frecvente"
        text="Răspunsuri despre publicarea pe portaluri, prețuri și perioada de probă, importul din alt CRM, ansambluri rezidențiale și activarea contului."
        actions={null}
        cover={<PageCover cover={PAGE_COVERS["/intrebari-frecvente"]!} />}
      />
      {groups.map((group) => (
        <Split key={group.id} id={group.id} title={group.title}>
          {/* Răspunsurile sunt mereu în HTML-ul de la server; închise, le ascunde chiar elementul `details`. */}
          <div className="sp-faq">
            {group.faqs.map((f) => (
              <details key={f.q}>
                <summary><h3>{f.q}</h3></summary>
                <p className="faq-answer">{f.a}</p>
              </details>
            ))}
          </div>
        </Split>
      ))}
      <section>
        <div className="sp-w">
          <p className="sp-after">
            Nu ai găsit răspunsul? Vezi{" "}
            <Link to="/functionalitati" className="sp-link">funcționalitățile</Link>,{" "}
            <Link to="/integrari" className="sp-link">integrările cu portalurile</Link>,{" "}
            <Link to="/dictionar-imobiliar" className="sp-link">dicționarul imobiliar</Link>{" "}
            sau scrie-ne din pagina de{" "}
            <Link to="/contact" className="sp-link">contact</Link>.
          </p>
        </div>
      </section>
      <EndBand title="Testează Habitoo cu agenția ta." text="Creează agenția în câteva minute, invită echipa și publică primele anunțuri pe portaluri dintr-un singur loc." />
    </PublicPage>
  );
}
