import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { IntegrationPageView } from "@/components/marketing/IntegrationPageView";
import { publicHead } from "@/components/marketing/public-head";
import { buildDynamicIntegrationPage, integrationPageAliasTarget, integrationPageBySlug as staticPageBySlug, integrationRelatedLinks, type IntegrationPage as IntegrationPageData } from "@/lib/portals/integration-pages";
import { integrationJsonLd } from "@/lib/portals/integration-jsonld";
import { getPublicDynamicFeedPortals } from "@/lib/dynamic-feed-portals.functions";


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
  component: IntegrationRoute,
});

function IntegrationRoute() {
  const { slug, logoUrl, dynamicPage, related } = Route.useLoaderData();
  const page = dynamicPage ?? staticPageBySlug(slug);
  if (!page) throw notFound();
  return <IntegrationPageView page={page} logoUrl={logoUrl} related={related} />;
}
