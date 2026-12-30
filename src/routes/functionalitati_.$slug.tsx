import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { faqPageJsonLd } from "@/components/marketing/FaqSection";
import { PublicLayout } from "@/components/marketing/PublicLayout";
import { Container } from "@/components/marketing/Section";
import { publicHead, SITE_URL } from "@/components/marketing/public-head";
import { FEATURE_PAGE_ALIASES, featurePageBySlug, type FeaturePage } from "@/lib/marketing/feature-pages";
import { getPublicDynamicFeedPortals } from "@/lib/dynamic-feed-portals.functions";
import { FeaturePageView } from "@/components/marketing/FeaturePageView";

function featureJsonLd(page: FeaturePage) {
  return [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Acasă", item: `${SITE_URL}/` },
        { "@type": "ListItem", position: 2, name: "Funcționalități", item: `${SITE_URL}/functionalitati` },
        { "@type": "ListItem", position: 3, name: page.name, item: `${SITE_URL}/functionalitati/${page.slug}` },
      ],
    },
    faqPageJsonLd(page.faq),
  ];
}

export const Route = createFileRoute("/functionalitati_/$slug")({
  loader: async ({ params }) => {
    const alias = FEATURE_PAGE_ALIASES[params.slug];
    if (alias) throw redirect({ to: "/functionalitati/$slug", params: { slug: alias }, statusCode: 301 });
    const page = featurePageBySlug(params.slug);
    if (!page) throw notFound();
    return { slug: page.slug, dynamic: await getPublicDynamicFeedPortals() };
  },
  head: ({ loaderData }) => {
    const page = loaderData ? featurePageBySlug(loaderData.slug) : null;
    if (!page) return { meta: [{ title: "Pagină indisponibilă — Habitoo" }, { name: "robots", content: "noindex" }] };
    return publicHead({ path: `/functionalitati/${page.slug}`, title: page.title, description: page.description, jsonLd: featureJsonLd(page) });
  },
  notFoundComponent: () => (
    <PublicLayout>
      <Container className="py-24 text-center">
        <h1 className="text-3xl font-semibold text-navy">Pagina nu există</h1>
        <Link to="/functionalitati" className="mt-4 inline-block text-primary underline">Vezi toate funcționalitățile</Link>
      </Container>
    </PublicLayout>
  ),
  component: FeaturePageRoute,
});

function FeaturePageRoute() {
  const { slug, dynamic = [] } = Route.useLoaderData();
  const page = featurePageBySlug(slug);
  if (!page) throw notFound();
  return <FeaturePageView page={page} dynamic={dynamic} />;
}
