import { displayLocality } from "@/lib/locality-name";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { PublicPage } from "@/components/marketing/PageParts";
import { publicHead } from "@/components/marketing/public-head";
import { ProfileOfferList } from "@/components/marketing/ProfileOfferList";
import { fetchAgencyPage } from "@/lib/public-profiles.functions";
import { PublicAgencyLogo } from "@/components/marketing/PublicAgencyLogo";
import { agencyPageMissing, agencyPagePath, PROFILE_MAX_PAGE, profilePageParam } from "@/lib/marketing/agency-seo";
import { agencyPageHead } from "@/lib/marketing/agency-head";

const FOOTER = "Agenții imobiliare care lucrează cu Habitoo CRM.";

export const Route = createFileRoute("/agentii/$slug")({
  validateSearch: (s: Record<string, unknown>): { pagina?: number } => { const n = profilePageParam(s["pagina"]); return n > 1 ? { pagina: n } : {}; },
  // The raw URL value can still reach here when validation drops it (?pagina=abc, 0, -3): read it the same way, as page 1.
  loaderDeps: ({ search }) => ({ pagina: profilePageParam(search.pagina) }),
  loader: async ({ params, deps }) => {
    if (deps.pagina > PROFILE_MAX_PAGE) throw notFound();
    const data = await fetchAgencyPage({ data: { slug: params.slug, page: deps.pagina } });
    if (!data || agencyPageMissing(deps.pagina, data.offers)) throw notFound();
    return data;
  },
  head: ({ loaderData }) => {
    if (!loaderData) return publicHead({ path: "/agentii", title: "Agenția nu a fost găsită | Habitoo CRM", description: "Pagina căutată nu există sau nu mai este disponibilă.", noindex: true });
    return agencyPageHead(loaderData.agency, loaderData.offers);
  },
  errorComponent: () => (
    <PublicPage footerDescription={FOOTER}>
      <div className="sp-w sp-miss">
        <h1>Agenția nu a putut fi încărcată.</h1>
        <div className="sp-act"><Link to="/agentii" className="sp-gh">Înapoi la lista agențiilor</Link></div>
      </div>
    </PublicPage>
  ),
  notFoundComponent: () => (
    <PublicPage footerDescription={FOOTER}>
      <div className="sp-w sp-miss">
        <h1>Agenția nu a fost găsită.</h1>
        <p>Pagina căutată nu există sau nu mai este disponibilă.</p>
        <div className="sp-act"><Link to="/agentii" className="sp-gh">Înapoi la lista agențiilor</Link></div>
      </div>
    </PublicPage>
  ),
  component: AgencyProfilePage,
});

function AgencyProfilePage() {
  const { agency, offers } = Route.useLoaderData();
  return (
    <PublicPage footerDescription={FOOTER}>
      <div className="sp-w sp-agh">
        <span className="sp-agh__logo ds-plate">
          <PublicAgencyLogo name={agency.name} logoUrl={agency.logoUrl} className="size-full object-contain" />
        </span>
        <div>
          <h1 className={agency.name.length > 28 ? "sp-h1-long" : undefined}>{agency.name}</h1>
          {agency.city ? <p>{displayLocality(agency.city)}</p> : null}
          <div className="sp-agh__links">
            {agency.phone ? <a href={`tel:${agency.phone.replace(/\s+/g, "")}`} className="sp-link">{agency.phone}</a> : null}
            {agency.email ? <a href={`mailto:${agency.email}`} className="sp-link">{agency.email}</a> : null}
            {agency.website ? <a href={agency.website} rel="noopener nofollow" target="_blank" className="sp-link">{agency.website.replace(/^https?:\/\//, "")}</a> : null}
          </div>
        </div>
      </div>
      <section className="sp-sec-top0">
        <div className="sp-w sp-agb">
          {agency.description ? <div className="sp-prose sp-agb__text">{agency.description.split(/\n\s*\n/).map((paragraph, index) => <p key={index} className="whitespace-pre-line">{paragraph}</p>)}</div> : null}
          <div className="sp-agb__offers">
            <h2>Oferte ({offers.total})</h2>
            <ProfileOfferList offers={offers} pageHref={(p) => agencyPagePath(agency.slug, p)} />
          </div>
          <Link to="/agentii" className="sp-link">Înapoi la lista agențiilor</Link>
        </div>
      </section>
    </PublicPage>
  );
}
