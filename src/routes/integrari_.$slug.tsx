import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { PortalLogoStack } from "@/components/app/PortalLogo";
import { CtaBand } from "@/components/marketing/CtaBand";
import { PublicLayout } from "@/components/marketing/PublicLayout";
import { Eyebrow, Container, Section } from "@/components/marketing/Section";
import { publicHead } from "@/components/marketing/public-head";
import { buildDynamicIntegrationPage, integrationPageAliasTarget, integrationPageBySlug as staticPageBySlug, integrationRelatedLinks, RELATED_CTA_TEXT, type IntegrationPage as IntegrationPageData } from "@/lib/portals/integration-pages";
import { integrationJsonLd } from "@/lib/portals/integration-jsonld";
import { getPublicDynamicFeedPortals } from "@/lib/dynamic-feed-portals.functions";
import { PublicAnswer } from "@/components/marketing/PublicAnswer";
import { introBelowAnswer } from "@/lib/marketing/answer-content";
import { PortalActivationDemo } from "@/components/marketing/PortalActivationDemo";


export const Route = createFileRoute("/integrari_/$slug")({
  // Adresele alternative (ex. /integrari/storia-olx) merg 301 spre pagina canonică,
  // cu query string-ul păstrat. Adresele necunoscute rămân 404, în loader.
  beforeLoad: ({ params, location }) => {
    if (staticPageBySlug(params.slug) || !integrationPageAliasTarget(params.slug)) return;
    const target = integrationPageAliasTarget(params.slug);
    if (target) {
      const query = location.searchStr.replace(/^\?+/, "");
      throw redirect({
        href: `/integrari/${target}${query ? `?${query}` : ""}`,
        statusCode: 301,
      });
    }
  },
  loader: async ({ params }) => {
    const page = staticPageBySlug(params.slug);
    const portals = await getPublicDynamicFeedPortals();
    if (page) return { slug: page.slug, logoUrl: null as string | null, dynamicPage: null as IntegrationPageData | null, related: integrationRelatedLinks(page, portals) };
    // Portalurile din SuperAdmin au pagină doar cât timp sunt active și vizibile public.
    const portal = portals.find((p) => p.id === params.slug);
    if (!portal) throw notFound();
    const dynamicPage = buildDynamicIntegrationPage(portal);
    return { slug: portal.id, logoUrl: portal.logo_url ? `/api/public/portal-logo/${portal.id}` : null, dynamicPage, related: dynamicPage.related.slice(0, 3) };
  },
  head: ({ loaderData }) => {
    const page = loaderData ? (loaderData.dynamicPage ?? staticPageBySlug(loaderData.slug)) : null;
    if (!page) return { meta: [{ title: "Integrare indisponibilă — Habitoo" }, { name: "robots", content: "noindex" }] };
    return publicHead({
      path: `/integrari/${page.slug}`,
      title: page.title,
      description: page.description,
      jsonLd: integrationJsonLd(page),
    });
  },
  component: IntegrationPage,
});

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="text-2xl font-semibold tracking-tight text-navy">{children}</h2>;
}

function IntegrationPage() {
  const { slug, logoUrl, dynamicPage, related } = Route.useLoaderData();
  const page = dynamicPage ?? staticPageBySlug(slug);
  if (!page) throw notFound();
  return (
    <PublicLayout>
      <section className="mk-page-hero border-b">
        <Container className="py-14 sm:py-20">
          <nav aria-label="Navigare" className="mb-6 text-sm text-muted-foreground">
            <Link to="/" className="hover:underline">Acasă</Link> ›{" "}
            <Link to="/integrari" className="hover:underline">Integrări</Link> › <span>{page.name}</span>
          </nav>
          <Eyebrow className="mb-4">Integrări</Eyebrow>
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            {logoUrl ? (
              <span className="ds-plate inline-flex shrink-0 items-center px-4 py-3"><img src={logoUrl} alt={`Logo ${page.name}`} width={200} height={64} className="h-14 w-auto max-w-[200px] object-contain" /></span>
            ) : (
              <PortalLogoStack portalId={page.portalId} name={page.name} size={64} className="shrink-0" />
            )}
            <h1 className="text-4xl font-semibold tracking-tight text-balance text-navy sm:text-5xl">
              {`Integrare Habitoo CRM cu ${page.name}`}
            </h1>
          </div>
          <PublicAnswer path={`/integrari/${slug}`} />
          {page.announcement ? (
            <p role="note" className="mt-6 max-w-3xl rounded-lg border border-border bg-muted px-4 py-3 font-medium text-foreground">
              {page.announcement}
            </p>
          ) : null}
          <div className="mt-6 max-w-3xl space-y-4 text-base text-muted-foreground sm:text-lg">
            {introBelowAnswer(`/integrari/${slug}`, page.intro).map((p) => <p key={p}>{p}</p>)}
            {page.website ? (
              <p>
                Site oficial:{" "}
                <a href={page.website.href} target="_blank" rel="noopener" className="font-medium text-primary underline-offset-4 hover:underline">
                  {page.website.label}
                </a>
              </p>
            ) : null}
            <p>{page.whyHabitoo}</p>
          </div>
        </Container>
      </section>
      <Section>
        <Container className="grid max-w-5xl gap-12 md:grid-cols-2">
          <div className="space-y-4">
            <H2>Ce poți face</H2>
            <ul className="list-disc space-y-2 pl-5 text-foreground">
              {page.canDo.map((t) => <li key={t}>{t}</li>)}
            </ul>
          </div>
          <div className="space-y-4">
            <H2>Cum lucrezi în fiecare zi</H2>
            {page.dailyWork.map((t) => <p key={t} className="text-foreground">{t}</p>)}
          </div>
          <div className="min-w-0 space-y-4">
            <H2>Cum activezi</H2>
            <PortalActivationDemo
              name={page.name}
              text={page.activationText}
              logo={logoUrl ? (
                <span className="ds-plate inline-flex size-10 items-center justify-center p-1"><img src={logoUrl} alt="" width={40} height={40} loading="lazy" className="size-full object-contain" /></span>
              ) : (
                <PortalLogoStack portalId={page.portalId} name={page.name} size={40} />
              )}
            />
          </div>
          <div className="space-y-4">
            <H2>Bine de știut</H2>
            <ul className="list-disc space-y-2 pl-5 text-foreground">
              {page.notes.map((t) => <li key={t}>{t}</li>)}
            </ul>
          </div>
        </Container>
      </Section>
      <Section tone="muted">
        <Container className="max-w-3xl space-y-6">
          <H2>Întrebări frecvente</H2>
          {page.faq.map((f) => (
            <div key={f.q}>
              <h3 className="font-semibold text-navy">{f.q}</h3>
              <p className="mt-1 text-muted-foreground">{f.a}</p>
            </div>
          ))}
        </Container>
      </Section>
      <Section>
        <Container className="max-w-3xl space-y-4">
          <H2>Vezi și</H2>
          <ul className="flex flex-wrap gap-3">
            {related.map((r) => (
              <li key={r.slug}>
                <Link to="/integrari/$slug" params={{ slug: r.slug }} className="ds-card ds-feature-card lift inline-block px-4 py-2.5 text-sm font-semibold text-navy">
                  {r.name}
                </Link>
              </li>
            ))}
            {page.slug === "storia" && <li><Link to="/functionalitati/$slug" params={{ slug: "ansambluri-rezidentiale" }} className="ds-card ds-feature-card lift inline-block px-4 py-2.5 text-sm font-semibold text-navy">Ansambluri rezidențiale</Link></li>}
            <li><Link to="/functionalitati/$slug" params={{ slug: "proprietati" }} className="ds-card ds-feature-card lift inline-block px-4 py-2.5 text-sm font-semibold text-navy">Gestiunea proprietăților</Link></li>
          </ul>
          <p className="text-sm">
            <Link to="/integrari" className="text-primary underline">Toate integrările</Link>
            {" · "}
            <Link to="/functionalitati" className="text-primary underline">Funcționalități</Link>
          </p>
        </Container>
      </Section>
      <CtaBand text={RELATED_CTA_TEXT} />
    </PublicLayout>
  );
}
