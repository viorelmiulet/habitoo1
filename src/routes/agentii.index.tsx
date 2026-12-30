import { createFileRoute, Link } from "@tanstack/react-router";
import { PageCover } from "@/components/marketing/Cover";
import { CrmLink } from "@/components/marketing/CrmLink";
import { EndBand, MoreLinks, PageHero, PublicPage, Questions, Split } from "@/components/marketing/PageParts";
import { PAGE_COVERS } from "@/lib/marketing/page-covers";
import { publicHead, SITE_URL } from "@/components/marketing/public-head";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { listPublicPartners } from "@/lib/public-partners.functions";
import { getPublicDynamicFeedPortals } from "@/lib/dynamic-feed-portals.functions";
import { type PublicPartner } from "@/lib/public-partners";
import { PublicAgencyLogo } from "@/components/marketing/PublicAgencyLogo";
import {
  PUBLIC_PARTNER_AGENCIES_DESCRIPTION,
  PUBLIC_PARTNER_AGENCIES_PATH,
  PUBLIC_PARTNER_AGENCIES_TITLE,
  partnerAgenciesFaq,
  partnerListingRules,
  partnerProgramSections,
} from "@/components/marketing/partner-agencies-content";

export const Route = createFileRoute("/agentii/")({
  loader: async () => {
    const [partners, dynamic] = await Promise.all([listPublicPartners(), getPublicDynamicFeedPortals()]);
    return { partners, dynamic };
  },
  head: ({ loaderData }) => {
    const partners = loaderData?.partners ?? [];
    return publicHead({
      path: PUBLIC_PARTNER_AGENCIES_PATH,
      title: PUBLIC_PARTNER_AGENCIES_TITLE,
      description: PUBLIC_PARTNER_AGENCIES_DESCRIPTION,
      noindex: partners.length === 0,
      jsonLd: [
        ...pageJsonLd({
          path: PUBLIC_PARTNER_AGENCIES_PATH,
          name: "Agenții partenere Habitoo",
          description: PUBLIC_PARTNER_AGENCIES_DESCRIPTION,
        }),
        {
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Agenții partenere Habitoo",
          url: `${SITE_URL}${PUBLIC_PARTNER_AGENCIES_PATH}`,
          mainEntity: {
            "@type": "ItemList",
            itemListElement: partners.map((p, i) => ({
              "@type": "ListItem",
              position: i + 1,
              name: p.name,
              ...(p.slug ? { url: `${SITE_URL}${PUBLIC_PARTNER_AGENCIES_PATH}/${p.slug}` } : {}),
            })),
          },
        },
      ],
    });
  },
  component: PartnersPage,
});

function PartnerCard({ partner }: { partner: PublicPartner }) {
  const body = (
    <>
      <span className="sp-ag__logo ds-plate">
        <PublicAgencyLogo name={partner.name} logoUrl={partner.logoUrl} className="size-full object-contain" />
      </span>
      <span className="sp-ag__name">{partner.name}</span>
    </>
  );
  return (
    <li>
      {partner.slug ? <Link to="/agentii/$slug" params={{ slug: partner.slug }} className="sp-ag">{body}</Link> : <div className="sp-ag">{body}</div>}
    </li>
  );
}

function PartnersPage() {
  const { partners, dynamic } = Route.useLoaderData();
  return (
    <PublicPage footerDescription="Agențiile imobiliare care lucrează cu Habitoo CRM.">
      <PageHero
        path={PUBLIC_PARTNER_AGENCIES_PATH}
        title="Agențiile partenere Habitoo"
        text="Agențiile imobiliare care lucrează zilnic în Habitoo CRM: își publică anunțurile pe portaluri, colaborează cu alte agenții și își urmăresc lead-urile și comisioanele din același sistem."
        note={partners.length > 0 ? `${partners.length} ${partners.length === 1 ? "agenție parteneră" : "agenții partenere"} Habitoo.` : undefined}
        cover={<PageCover cover={PAGE_COVERS[PUBLIC_PARTNER_AGENCIES_PATH]!} />}
      />
      <section className="sp-sec-top0">
        <div className="sp-w">
          {partners.length === 0 ? (
            <div className="sp-box">
              <h2>Lista se completează pe măsură ce agențiile își deschid contul în Habitoo.</h2>
              <p>
                O agenție reală apare aici automat când își deschide contul — fără dosar de
                înscriere, fără aprobare și fără taxă de listare. Spune-ne ce cauți și îți spunem ce agenții
                partenere lucrează în zona ta, sau creează contul agenției tale și intri în listă imediat.
              </p>
              <div className="sp-act">
                <Link to="/contact" className="sp-gb">Scrie-ne ce cauți</Link>
                <CrmLink to="/register" className="sp-gh">Creează agenția</CrmLink>
              </div>
            </div>
          ) : (
            <ul className="sp-ags">
              {partners.map((p) => <PartnerCard key={p.name + (p.logoUrl ?? "")} partner={p} />)}
            </ul>
          )}
        </div>
      </section>
      <Split title="Ce înseamnă să lucrezi în Habitoo">
        <div className="sp-parts">
          {partnerProgramSections(dynamic).map((section) => (
            <section key={section.title}>
              <h3>{section.title}</h3>
              <p>{section.text}</p>
              {section.to && section.linkLabel ? <Link to={section.to} className="sp-link">{section.linkLabel}</Link> : null}
            </section>
          ))}
        </div>
      </Split>
      <Split title="Regulile listei, scrise explicit">
        <ul className="sp-parts">
          {partnerListingRules.map((rule) => (
            <li key={rule.title}>
              <h3>{rule.title}</h3>
              <p>{rule.text}</p>
            </li>
          ))}
        </ul>
      </Split>
      <Questions title="Întrebări despre lista agențiilor partenere" items={partnerAgenciesFaq} />
      <MoreLinks title="Continuă cu" links={[
        { href: "/integrari", label: "Portaluri conectate" },
        { href: "/colaborare-intre-agentii", label: "Colaborare între agenții" },
        { href: "/preturi", label: "Prețuri" },
        { href: "/contact", label: "Contact" },
      ]} />
      <EndBand />
    </PublicPage>
  );
}
