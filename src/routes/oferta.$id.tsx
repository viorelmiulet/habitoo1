import { Reveal } from "@/components/motion";
import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { PublicLayout } from "@/components/marketing/PublicLayout";
import { Container, Section } from "@/components/marketing/Section";
import { publicHead } from "@/components/marketing/public-head";
import { getPublicOffer } from "@/lib/public-offer.functions";
import { mediaOriginForHost } from "@/lib/site-feed/config";
import { feedImageUrl } from "@/lib/site-feed/mapper";
import { getCurrentHostname } from "@/lib/current-host";
import { formatMoney } from "@/lib/format";
import { contactLines, safeAccent } from "@/lib/materials";
import { offerOgMeta } from "@/lib/share";
import { isUuid, offerJsonLd } from "@/lib/marketing/offer-seo";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PhotoViewer } from "@/components/app/PhotoViewer";
import { OfferAgentCard } from "@/components/marketing/OfferAgentCard";

export const Route = createFileRoute("/oferta/$id")({
  loader: async ({ params }) => {
    const offer = await getPublicOffer({ data: { id: params.id } });
    if (!offer) throw notFound();
    // Old UUID links move permanently to the stable SEO address.
    if (offer.slug && (isUuid(params.id) || params.id !== offer.slug)) throw redirect({ to: "/oferta/$id", params: { id: offer.slug }, statusCode: 301 });
    return { offer };
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return {
        meta: [{ title: "Ofertă indisponibilă — Habitoo" }, { name: "robots", content: "noindex, nofollow" }],
      };
    }
    const { offer } = loaderData;
    const title = `${offer.title} — ${offer.city ?? "România"} | Habitoo`;
    const description =
      offer.description?.slice(0, 155) ??
      `${offer.title} în ${offer.city ?? "România"}. Detalii, fotografii și contact prin agenția care administrează oferta.`;
    // Only eligible offers are indexed; others stay reachable but noindex.
    const og = offerOgMeta(offer);
    const path = `/oferta/${offer.slug ?? offer.id}`;
    const jsonLd = offer.slug ? offerJsonLd({ ...offer, slug: offer.slug, agent: offer.agent, image: offer.images[0] ? og.image : null }) : undefined;
    const head = publicHead({ path, title, description, ogDescription: og.description, noindex: !offer.indexable, jsonLd });
    if (offer.canonicalUrl) head.links = head.links.map((l) => (l.rel === "canonical" ? { ...l, href: offer.canonicalUrl! } : l));
    const replaced: Record<string, string | null> = {
      "og:image": og.image, "twitter:image": og.image, "og:site_name": og.siteName,
      "og:image:width": og.width ? String(og.width) : null, "og:image:height": og.height ? String(og.height) : null,
    };
    head.meta = head.meta.flatMap((m) => {
      const key = m.property ?? m.name;
      if (!key || !(key in replaced)) return [m];
      const content = replaced[key];
      return content ? [{ ...m, content }] : [];
    });
    return head;
  },
  notFoundComponent: OfferNotFound,
  errorComponent: OfferNotFound,
  component: OfferPage,
});

function OfferNotFound() {
  return (
    <PublicLayout>
      <Section>
        <Container>
          <h1 className="text-2xl font-semibold">Oferta nu mai este disponibilă</h1>
          <p className="mt-2 text-muted-foreground">
            Este posibil ca anunțul să fi fost retras sau vândut.
          </p>
          <Link to="/" className="mt-4 inline-block text-primary underline">
            Înapoi la pagina principală
          </Link>
        </Container>
      </Section>
    </PublicLayout>
  );
}

function OfferPage() {
  const { offer } = Route.useLoaderData();
  const origin = mediaOriginForHost(getCurrentHostname());
  const [openAt, setOpenAt] = useState<number | null>(null);
  const photos = offer.images.map((image) => ({ src: feedImageUrl(origin, image.id), alt: image.alt ?? offer.title }));

  const specs: [string, string][] = [
    ["Tip", offer.propertyType],
    ["Tranzacție", offer.transactionKind === "rent" ? "Închiriere" : "Vânzare"],
    offer.rooms ? ["Camere", String(offer.rooms)] : null,
    offer.bathrooms ? ["Băi", String(offer.bathrooms)] : null,
    offer.surface ? ["Suprafață", `${offer.surface} m²`] : null,
    offer.usableSurface ? ["Suprafață utilă", `${offer.usableSurface} m²`] : null,
    offer.landSurface ? ["Teren", `${offer.landSurface} m²`] : null,
    offer.floor !== null ? ["Etaj", String(offer.floor)] : null,
    offer.buildYear ? ["An construcție", String(offer.buildYear)] : null,
  ].filter((v): v is [string, string] => Array.isArray(v));

  const branding = offer.branding;
  const accent = safeAccent(branding.accent);
  const contacts = contactLines(branding);

  return (
    <PublicLayout>
      <Section>
        <Container className="space-y-8">
          {/* Identitatea agenției care trimite oferta, nu a platformei. */}
          <div
            className="flex flex-wrap items-center justify-between gap-4 border-b-[3px] pb-4"
            style={{ borderBottomColor: accent }}
          >
            {branding.logoUrl ? (
              <img
                src={branding.logoUrl}
                alt={branding.agencyName}
                className="max-h-14 w-auto max-w-52 object-contain"
              />
            ) : (
              <span className="text-xl font-semibold tracking-tight">{branding.agencyName}</span>
            )}
            <span className="text-sm text-muted-foreground">{branding.agencyName}</span>
          </div>

          <header className="space-y-2">
            <p className="text-sm text-muted-foreground">
              {[offer.district, offer.city, offer.county].filter(Boolean).join(", ")}
              {offer.reference ? ` · Ref. ${offer.reference}` : ""}
            </p>
            <h1 className="text-3xl font-semibold tracking-tight">{offer.title}</h1>
            <p className="text-2xl font-semibold" style={{ color: accent }}>
              {offer.price ? formatMoney(offer.price, offer.currency) : "Preț la cerere"}
            </p>
          </header>

          {offer.images.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {offer.images.slice(0, 6).map((img, index) => (
                <Button
                  key={img.id}
                  type="button"
                  variant="ghost"
                  aria-label={`Deschide fotografia ${index + 1} din ${photos.length}`}
                  onClick={() => setOpenAt(index)}
                  className="relative block h-auto w-full overflow-hidden rounded-xl p-0 hover:bg-transparent"
                >
                  <img
                    src={feedImageUrl(origin, img.id)}
                    alt={img.alt ?? offer.title}
                    loading={index === 0 ? "eager" : "lazy"}
                    className="aspect-[4/3] w-full object-cover"
                  />
                  {index === 5 && photos.length > 6 ? <span className="absolute inset-0 flex items-center justify-center bg-black/60 text-3xl font-semibold text-white">+{photos.length - 6}</span> : null}
                </Button>
              ))}
            </div>
          ) : null}

          <Reveal>
          <dl className="lift grid gap-4 rounded-xl border border-border p-5 sm:grid-cols-3">
            {specs.map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          </Reveal>

          {offer.description ? (
            <div className="space-y-2">
              <h2 className="text-xl font-semibold">Descriere</h2>
              <p className="whitespace-pre-line text-muted-foreground">{offer.description}</p>
            </div>
          ) : null}

          {offer.features.length || offer.utilities.length ? (
            <Reveal className="grid gap-6 sm:grid-cols-2">
              {offer.features.length ? (
                <div>
                  <h2 className="mb-2 text-lg font-semibold">Dotări</h2>
                  <ul className="list-inside list-disc text-muted-foreground">
                    {offer.features.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {offer.utilities.length ? (
                <div>
                  <h2 className="mb-2 text-lg font-semibold">Utilități</h2>
                  <ul className="list-inside list-disc text-muted-foreground">
                    {offer.utilities.map((u) => (
                      <li key={u}>{u}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </Reveal>
          ) : null}

          <Reveal><OfferAgentCard agent={offer.agent} agencyName={branding.agencyName} agencyLogoUrl={branding.logoUrl} agencyContacts={contacts} /></Reveal>

          <footer className="space-y-1 border-t border-border pt-4 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">{branding.agencyName}</p>
            {contacts.length ? <p>{contacts.join(" · ")}</p> : null}
            {branding.showHabitoo ? (
              <p className="text-xs">Material generat cu Habitoo CRM</p>
            ) : null}
          </footer>
        </Container>
      </Section>
      <PhotoViewer images={photos} title={offer.title} openAt={openAt} onOpenAtChange={setOpenAt} />
    </PublicLayout>
  );
}
