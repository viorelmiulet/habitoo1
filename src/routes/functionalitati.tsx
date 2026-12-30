import { createFileRoute } from "@tanstack/react-router";
import { HbIcon } from "@/components/icons/HbIcon";
import { PageCover } from "@/components/marketing/Cover";
import { Benefits, Block, EndBand, MoreLinks, PageHero, PublicPage } from "@/components/marketing/PageParts";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { publicHead, SITE_URL } from "@/components/marketing/public-head";
import { publicPagePhotos } from "@/components/marketing/public-page-photos";
import { FEATURE_CATEGORIES, FEATURE_ENTRIES, featureHref } from "@/lib/marketing/feature-pages";
import { featureGlyph, PAGE_COVERS } from "@/lib/marketing/page-covers";
import { portalsLabel, publicPortalCount, withPublicPortalCount } from "@/lib/portals/integration-pages";
import { getPublicDynamicFeedPortals } from "@/lib/dynamic-feed-portals.functions";

export const withPortalCount = withPublicPortalCount;

const N = publicPortalCount();
const INTRO = `Habitoo reunește într-un singur loc toate modulele de care are nevoie agenția, inclusiv publicarea pe ${portalsLabel(N)}, cele mai multe integrări dintre CRM-urile imobiliare din România.`;

function featuresItemListJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Funcționalități Habitoo CRM",
    numberOfItems: FEATURE_ENTRIES.length,
    itemListElement: FEATURE_ENTRIES.map((e, i) => ({ "@type": "ListItem", position: i + 1, name: e.name, url: `${SITE_URL}${featureHref(e)}` })),
  };
}

const TITLE = "Funcționalități CRM imobiliar pentru agenții | Habitoo";
const DESCRIPTION =
  "Modulele Habitoo, CRM imobiliar complet: proprietăți cu media manager, contacte 360°, cereri, pipeline de lead-uri, matching automat, calendar și rapoarte.";

export const Route = createFileRoute("/functionalitati")({
  loader: () => getPublicDynamicFeedPortals(),
  head: () =>
    publicHead({
      ogImage: publicPagePhotos.features.ogImage,
      path: "/functionalitati",
      title: TITLE,
      description: DESCRIPTION,
      jsonLd: [...pageJsonLd({ path: "/functionalitati", name: "Funcționalități", description: DESCRIPTION, type: "WebPage", about: "software" }), featuresItemListJsonLd()],
    }),
  component: FeaturesPage,
});

/** Ce ține de platformă și nu are pagină proprie. */
const platform = [
  { glyph: "usr", title: "Echipă și roluri", text: "Admin de agenție și agenți, cu permisiuni diferite. Fiecare agenție își vede doar propriile date." },
  { glyph: "bel", title: "Notificări", text: "Lead-uri atribuite, vizionări confirmate și actualizări importante, direct în aplicație." },
  { glyph: "cer", title: "Căutare globală", text: "Găsești proprietăți, contacte, cereri și lead-uri dintr-un singur câmp de căutare." },
  { glyph: "jur", title: "Jurnal de audit", text: "Modificările importante rămân înregistrate: cine, ce și când a schimbat." },
] as const;

/** Pagina cu toate modulele, scurtă: copertă, apoi modulele pe grupe, fiecare cu iconița, o propoziție și linkul ei. */
function FeaturesPage() {
  const dynamic = Route.useLoaderData() ?? [];
  return (
    <PublicPage>
      <PageHero
        path="/functionalitati"
        crumbs={[{ label: "Acasă", to: "/" }, { label: "Funcționalități" }]}
        title="Toate modulele de care are nevoie o agenție imobiliară, într-un singur CRM"
        text="Fiecare modul funcționează împreună cu celelalte: proprietățile alimentează matching-ul, cererile generează lead-uri, iar activitățile apar în calendar și în rapoarte."
        cover={<PageCover cover={PAGE_COVERS["/functionalitati"]!} />}
      />
      {FEATURE_CATEGORIES.map((category, index) => (
        <Block key={category} title={category} text={index === 0 ? withPortalCount(INTRO, dynamic) : undefined}>
          <ul className="sp-mods">
            {FEATURE_ENTRIES.filter((entry) => entry.category === category).map((entry) => (
              <li key={entry.key} data-feature-card>
                <a href={featureHref(entry)} className="hb-h">
                  <HbIcon glyph={featureGlyph(entry.to)} size="m" />
                  <span>
                    <h3>{entry.name}</h3>
                    <small>{withPortalCount(entry.summary, dynamic)}</small>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </Block>
      ))}
      <Benefits title="Baza pe care lucrează toate modulele" text="Securitate, roluri și trasabilitate sunt parte din produs, nu opțiuni suplimentare." items={platform.map((item) => ({ ...item }))} />
      <MoreLinks links={[{ href: "/despre", label: "Află mai multe despre platformă" }, { href: "/intrebari-frecvente", label: "Întrebări frecvente" }, { href: "/integrari", label: "Integrări" }, { href: "/preturi", label: "Prețuri" }]} />
      <EndBand
        title="Vezi modulele în acțiune, pe datele agenției tale."
        text="Creează agenția, invită echipa și adaugă primele proprietăți și cereri. Sau programează o demonstrație ghidată."
      />
    </PublicPage>
  );
}
