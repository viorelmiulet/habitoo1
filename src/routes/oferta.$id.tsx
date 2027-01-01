import { Reveal } from "@/components/motion";
import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { PublicLayout } from "@/components/marketing/PublicLayout";
import { Container, Section } from "@/components/marketing/Section";
import { getPublicOffer } from "@/lib/public-offer.functions";
import { mediaOriginForHost } from "@/lib/site-feed/config";
import { feedImageUrl } from "@/lib/site-feed/mapper";
import { getCurrentHostname } from "@/lib/current-host";
import { formatMoney } from "@/lib/format";
import { withPlusVat } from "@/lib/price-vat";
import { offerPriceStyle } from "@/lib/contrast";
import { contactLines, safeAccent } from "@/lib/materials";
import { isUuid, offerBreadcrumbItems } from "@/lib/marketing/offer-seo";
import { offerHead } from "@/lib/marketing/offer-head";
import { useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { PhotoViewer } from "@/components/app/PhotoViewer";
import { OfferAgentCard } from "@/components/marketing/OfferAgentCard";
import { PublicAgencyLogo } from "@/components/marketing/PublicAgencyLogo";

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
    return offerHead(loaderData.offer);
  },
  notFoundComponent: OfferNotFound,
  errorComponent: OfferNotFound,
  component: OfferPage,
});

const CRUMB_LINK = "inline-flex min-h-11 items-center font-semibold text-gold-dark hover:underline";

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
  const photoAlt = (alt: string | null, index: number) => alt?.trim() || `${offer.title} – fotografia ${index + 1}`;
  const photos = offer.images.map((image, index) => ({ src: feedImageUrl(origin, image.id), alt: photoAlt(image.alt, index) }));
  const crumbs = offerBreadcrumbItems(offer);
  const agencySlug = offer.agent.agencySlug;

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
        <Container className="sp-offerpage space-y-8">
          {/* Același fir ca în JSON-LD (offerBreadcrumbItems). */}
          <nav aria-label="Fir de navigare">
            <ol className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
              {crumbs.map((crumb, index) => index === crumbs.length - 1 ? (
                <li key={crumb.path} aria-current="page" className="min-w-0 py-1 text-foreground">{crumb.name}</li>
              ) : (
                <li key={crumb.path} className="flex items-center gap-x-2">
                  {crumb.path === "/" ? <Link to="/" className={CRUMB_LINK}>{crumb.name}</Link>
                    : crumb.path === "/agentii" || !agencySlug ? <Link to="/agentii" className={CRUMB_LINK}>{crumb.name}</Link>
                    : <Link to="/agentii/$slug" params={{ slug: agencySlug }} className={CRUMB_LINK}>{crumb.name}</Link>}
                  <span aria-hidden>›</span>
                </li>
              ))}
            </ol>
          </nav>
          {/* Identitatea agenției care trimite oferta, nu a platformei. */}
          <div
            className="flex flex-wrap items-center justify-between gap-4 border-b-[3px] pb-4"
            style={{ borderBottomColor: accent }}
          >
            <PublicAgencyLogo name={branding.agencyName} logoUrl={branding.logoUrl} className="max-h-14 w-auto max-w-52 object-contain" />
            <span className="text-sm text-muted-foreground">{branding.agencyName}</span>
          </div>

          <header className="space-y-2">
            <p className="text-sm text-muted-foreground">
              {[offer.district, offer.city, offer.county].filter(Boolean).join(", ")}
              {offer.reference ? ` · Ref. ${offer.reference}` : ""}
            </p>
            <h1 className="text-3xl font-semibold tracking-tight">{offer.title}</h1>
            <p className="sp-oprice text-2xl font-semibold" style={offerPriceStyle(accent) as CSSProperties}>
              {offer.price ? withPlusVat(formatMoney(offer.price, offer.currency), { price_plus_vat: offer.pricePlusVat }) : "Preț la cerere"}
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
                    alt={photoAlt(img.alt, index)}
                    width={img.width && img.height ? img.width : 1200}
                    height={img.width && img.height ? img.height : 900}
                    decoding="async"
                    loading={index === 0 ? "eager" : "lazy"}
                    {...(index === 0 ? { fetchPriority: "high" as const } : {})}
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
