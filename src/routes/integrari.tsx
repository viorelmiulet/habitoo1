import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Minus } from "lucide-react";
import { useState } from "react";
import { publicPortalLogoSrc } from "@/components/app/PortalLogo";
import { PageCover } from "@/components/marketing/Cover";
import type { FaqItem } from "@/components/marketing/FaqSection";
import { faqPageJsonLd } from "@/components/marketing/FaqSection";
import { CountedTitle, IntegrationsIllustration } from "@/components/marketing/IntegrationsIllustration";
import { IntegrationsOverview } from "@/components/marketing/IntegrationsOverview";
import { Benefits, Block, EndBand, Lines, MoreLinks, PageHero, Prose, PublicPage, Questions } from "@/components/marketing/PageParts";
import { publicHead } from "@/components/marketing/public-head";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { getPublicDynamicFeedPortals } from "@/lib/dynamic-feed-portals.functions";
import { heroParts } from "@/lib/marketing/answer-content";
import { PAGE_COVERS } from "@/lib/marketing/page-covers";
import { integrationItemListJsonLd } from "@/lib/portals/integration-overview";
import { buildDynamicIntegrationPage, INTEGRATION_PAGES, integrationFeatures, numeralLabel, portalsLabel, publicPortalCount } from "@/lib/portals/integration-pages";
import { matchesPortalSearch } from "@/lib/portals/portal-search";

/** Plăcuță deschisă cu logo-ul real (local sau dinamic) + numele dedesubt; fără niciun logo rămâne chip-ul text. */
export function PortalChip({ portalId, name, logoUrl }: { portalId: string; name: string; logoUrl?: string | null }) {
  const src = logoUrl || publicPortalLogoSrc(portalId);
  if (!src) return <span className="ds-card inline-block px-3 py-2 text-sm font-medium text-navy">{name}</span>;
  return <span className="ds-card ds-feature-card lift flex w-36 flex-col items-center gap-2 p-2.5"><span className="ds-logo-plate w-full" data-logo-plate><img src={src} alt={`Logo ${name}`} width={120} height={36} loading="lazy" decoding="async" /></span><span className="w-full truncate text-center font-mono text-xs ds-text-2">{name}</span></span>;
}

export const PORTAL_COUNT = publicPortalCount([]);
const N = PORTAL_COUNT;
export const H1 = `Integrări cu ${portalsLabel(N)} imobiliare din România`;
const LEAD_TEXT = "Habitoo CRM are cele mai multe integrări cu portalurile imobiliare din România.";
const TITLE = `${numeralLabel(N, "integrare", "integrări")} cu portaluri imobiliare | Habitoo CRM`;
const DESCRIPTION = `Introduci anunțul o singură dată în Habitoo și îl publici pe ${portalsLabel(N)} imobiliare din România, cu actualizare și retragere automată.`;
const META_DESCRIPTION = `Habitoo CRM este conectat la ${portalsLabel(N)} imobiliare din România: introduci anunțul o dată, îl actualizezi și îl retragi automat, iar cererile intră în CRM.`;

const tablePages = INTEGRATION_PAGES.filter((p) => p.portalId !== "facebook_catalog");
const GROUPS = [
  { title: "Publicare directă din Habitoo", text: "Apeși Publică în fișa proprietății, iar anunțul pleacă imediat spre portal. Modificările și retragerea se trimit la fel, din Habitoo.", pages: tablePages.filter((p) => integrationFeatures(p).direct) },
  { title: "Portaluri care preiau anunțurile automat", text: "Bifezi portalul la ofertele alese, iar portalul le preia singur, periodic. Modificările și ofertele debifate se actualizează la următoarea preluare.", pages: tablePages.filter((p) => integrationFeatures(p).pulled) },
  { title: "Portaluri cu cereri de la clienți în CRM", text: "Mesajele clienților de pe aceste portaluri ajung ca lead-uri în Habitoo, la agentul proprietății, fără să le copiezi de mână.", pages: tablePages.filter((p) => integrationFeatures(p).leads) },
];
const WHY = [
  { title: "Un singur loc de lucru", text: "Introduci proprietatea o dată și alegi portalurile din aceeași fișă, fără conturi separate pentru fiecare portal." },
  { title: "Anunțuri mereu la zi", text: "Prețul, textul și pozele modificate în Habitoo ajung pe portaluri, iar la vânzare anunțul se retrage automat." },
  { title: "Nicio cerere pierdută", text: "Cererile clienților de pe portalurile care le trimit intră direct în CRM, la agentul responsabil." },
];
export const INTEGRARI_FAQ: FaqItem[] = [
  { q: "Pe câte portaluri pot publica din Habitoo?", a: `Din Habitoo poți publica pe ${portalsLabel(N)} imobiliare din România și internaționale. Lista completă, cu ce face fiecare integrare, este pe această pagină.` },
  { q: "Câte portaluri are Habitoo față de alte CRM-uri?", a: `Habitoo este conectat la ${portalsLabel(N)}, cele mai multe dintre CRM-urile imobiliare din România, iar lista completă e pe această pagină.` },
  { q: "Costă ceva în plus integrările?", a: "Integrările sunt incluse în abonamentul Habitoo. Pachetele sau promovările cumpărate direct de la portaluri rămân între agenție și portal." },
  { q: "Cine activează un portal?", a: "Administratorul agenției, din Setări → Portaluri. Unele portaluri se activează dintr-un clic, altele cer contul agenției de pe portal; fiecare pagină de integrare explică pașii." },
  { q: "Ce se întâmplă cu anunțurile la vânzare?", a: "Când marchezi proprietatea Vândută, Închiriată sau Arhivată, anunțul se retrage automat de pe portalurile pe care era publicat." },
];

export const MULTI_PORTAL_INTRO = [
  "Fiecare portal aduce alți clienți. Cu Habitoo nu mai copiezi același anunț în fiecare cont: introduci datele și pozele o singură dată, apoi alegi portalurile din fila Publicare.",
  "Apeși Publică și trimiterea continuă chiar dacă închizi pagina. Modifici prețul sau pozele tot în Habitoo; portalurile primesc varianta nouă direct sau la următoarea preluare.",
  "La Vândută, Închiriată sau Arhivată, anunțul se retrage automat de pe portalurile care permit asta. Vezi starea fiecărei publicări și primești o notificare dacă apare o problemă.",
  "Mesajele de pe portalurile compatibile ajung ca lead-uri la agentul proprietății. Administratorul activează fiecare integrare din Setări → Portaluri; detaliile și limitele sunt pe pagina ei.",
];

const deliveryDescriptions = [
  "Publicare directă: apeși Publică pentru a trimite anunțul și modificările. Retragerea automată este disponibilă doar pe portalurile care o permit.",
  "Preluare automată: portalul citește periodic ofertele alese din Habitoo. Modificările și retragerile apar la următoarea preluare.",
  "Catalog Facebook: alegi anunțurile pentru reclame. Cele dezactivate sau vândute ies din catalog la următoarea preluare.",
];

export const Route = createFileRoute("/integrari")({
  loader: () => getPublicDynamicFeedPortals(),
  head: ({ loaderData }) => {
    const count = PORTAL_COUNT + (loaderData?.length ?? 0);
    const title = `${numeralLabel(count, "integrare", "integrări")} cu portaluri imobiliare | Habitoo CRM`;
    const description = META_DESCRIPTION.replace(portalsLabel(N), portalsLabel(count));
    const faq = INTEGRARI_FAQ.map(item => ({ ...item, a: item.a.replace(portalsLabel(N), portalsLabel(count)) }));
    const list = integrationItemListJsonLd();
    const extra = (loaderData ?? []).map((p, i) => ({ "@type": "ListItem", position: list.itemListElement.length + i + 1, name: p.display_name, url: `https://www.habitoo.ro/integrari/${p.id}` }));
    return publicHead({
    path: "/integrari",
    title,
    description,
    jsonLd: [...pageJsonLd({ path: "/integrari", name: `Integrări cu ${portalsLabel(count)} imobiliare din România`, description }), { ...list, numberOfItems: list.numberOfItems + extra.length, itemListElement: [...list.itemListElement, ...extra] }, faqPageJsonLd(faq)],
  }); },
  component: IntegrationsPage,
});

const WHY_GLYPHS = ["pro", "fee", "lea"] as const;
const facebookCatalog = INTEGRATION_PAGES.filter((p) => p.portalId === "facebook_catalog");

type DirectoryGroup = { title: string; text: string; items: { slug: string; portalId: string; name: string; logoUrl?: string | null }[] };

/** Portalurile pe grupe, cu căutare după nume (cu sau fără diacritice). Fără JavaScript se văd toate. */
function PortalDirectory({ groups }: { groups: DirectoryGroup[] }) {
  const [query, setQuery] = useState("");
  const shown = groups.map((group) => ({ ...group, items: group.items.filter((item) => matchesPortalSearch(item.name, query)) })).filter((group) => group.items.length > 0);
  const found = new Set(shown.flatMap((group) => group.items.map((item) => item.slug))).size;
  return (
    <section id="portaluri">
      <div className="sp-w">
        <div className="sp-sh">
          <h2>Portalurile, pe grupe</h2>
        </div>
        <label htmlFor="cauta-portal" className="sr-only">Caută un portal după nume</label>
        <input id="cauta-portal" type="search" className="sp-q" placeholder="Caută un portal după nume" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} />
        <p className="sr-only" role="status">{query.trim() ? `${numeralLabel(found, "portal găsit", "portaluri găsite")}` : ""}</p>
        {shown.length === 0 ? <p className="sp-empty">Niciun portal nu se numește așa. Încearcă alt nume.</p> : null}
        <div className="sp-groups">
          {shown.map((group) => (
            <div key={group.title}>
              <h3>{group.title}</h3>
              <p>{group.text}</p>
              <ul className="sp-chipgrid">
                {group.items.map((item) => (
                  <li key={item.slug}>
                    <Link to="/integrari/$slug" params={{ slug: item.slug }} className="sp-chiplink"><PortalChip portalId={item.portalId} name={item.name} logoUrl={item.logoUrl} /></Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function IntegrationsPage() {
  const dynamic = Route.useLoaderData();
  const count = PORTAL_COUNT + dynamic.length;
  const title = `Integrări cu ${portalsLabel(count)} imobiliare din România`;
  const description = DESCRIPTION.replace(portalsLabel(N), portalsLabel(count));
  const faq = INTEGRARI_FAQ.map(item => ({ ...item, a: item.a.replace(portalsLabel(N), portalsLabel(count)) }));
  const dynamicItems = dynamic.map((p) => ({ slug: p.id, portalId: p.id, name: p.display_name, logoUrl: p.logo_url }));
  const groups: DirectoryGroup[] = [
    ...GROUPS.map((group, index) => ({
      title: group.title,
      text: group.text,
      items: [...group.pages.map((p) => ({ slug: p.slug, portalId: p.portalId, name: p.name })), ...(index === 0 ? [] : dynamicItems)],
    })),
    { title: "Reclame", text: deliveryDescriptions[2]!, items: facebookCatalog.map((p) => ({ slug: p.slug, portalId: p.portalId, name: p.name })) },
  ];
  // Sub titlu stau cele două propoziții împreună; dacă numărul de portaluri le-ar lungi peste limită, a doua trece în secțiunea de mai jos.
  const lead = `${LEAD_TEXT} ${description}`;
  return (
    <PublicPage footerDescription="CRM imobiliar pentru agențiile din România, într-o singură platformă.">
      <PageHero
        path="/integrari"
        crumbs={[{ label: "Acasă", to: "/" }, { label: "Integrări" }]}
        title={title}
        heading={<CountedTitle title={title} count={count} />}
        text={lead}
        cover={<PageCover cover={PAGE_COVERS["/integrari"]!} />}
      />
      <PortalDirectory groups={groups} />
      <Prose title="Publici pe mai multe portaluri dintr-un singur loc" paragraphs={[...heroParts("/integrari", lead).rest, ...MULTI_PORTAL_INTRO]} />
      <section className="sp-sec-tight">
        <div className="sp-w"><IntegrationsIllustration /></div>
      </section>
      <Block title="Ce face fiecare integrare">
          <div className="ds-table-box w-full">
            <table className="ds-table w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="p-3 font-medium">Portal</th><th className="p-3 text-center font-medium">Publicare</th><th className="p-3 text-center font-medium">Actualizare automată</th><th className="p-3 text-center font-medium">Retragere</th><th className="p-3 text-center font-medium">Cereri clienți în CRM</th>
                </tr>
              </thead>
              <tbody>
                {tablePages.map((p) => {
                  const f = integrationFeatures(p);
                  return (
                    <tr key={p.slug} className="border-b last:border-0">
                      <td className="p-3"><Link to="/integrari/$slug" params={{ slug: p.slug }} className="font-medium text-navy hover:underline">{p.name}</Link></td>
                      {[f.publish, f.update, f.withdraw, f.leads].map((v, i) => (
                        <td key={i} className="p-3 text-center">{v ? <Check className="inline size-4 ds-ai" aria-label="Da" /> : <Minus className="inline size-4 ds-text-3" aria-label="Nu" />}</td>
                      ))}
                    </tr>
                  );
                })}
                {dynamic.map(p => { const f = integrationFeatures(buildDynamicIntegrationPage(p)); return <tr key={p.id} className="border-b last:border-0"><td className="p-3"><Link to="/integrari/$slug" params={{ slug: p.id }} className="font-medium text-navy hover:underline">{p.display_name}</Link></td>{[f.publish, f.update, f.withdraw, f.leads].map((v, i) => <td key={i} className="p-3 text-center">{v ? <Check className="inline size-4 ds-ai" aria-label="Da" /> : <Minus className="inline size-4 ds-text-3" aria-label="Nu" />}</td>)}</tr>; })}
              </tbody>
            </table>
          </div>
      </Block>
      <Benefits title="De ce contează" items={WHY.map((item, index) => ({ glyph: WHY_GLYPHS[index] ?? "por", title: item.title, text: item.text }))} />
      <section>
        <div className="sp-w">
          <IntegrationsOverview dynamic={dynamic} />
        </div>
      </section>
      <Lines title="Bine de știut" items={deliveryDescriptions} />
      <Questions title="Întrebări despre integrări" items={faq} />
      <MoreLinks links={[{ href: "/dezvoltatori", label: "Ești portal? Documentația pentru parteneri" }, { href: "/intrebari-frecvente", label: "Întrebări frecvente" }, { href: "/functionalitati", label: "Funcționalități" }]} />
      <EndBand text="Creează agenția în câteva minute, invită echipa și lucrează dintr-un singur sistem." />
    </PublicPage>
  );
}
