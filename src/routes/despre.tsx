import { createFileRoute, Link } from "@tanstack/react-router";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { publicHead } from "@/components/marketing/public-head";
import { CountUp } from "@/components/motion";
import { PageCover } from "@/components/marketing/Cover";
import { Benefits, type Benefit, EndBand, PageHero, PublicPage, Split, Steps } from "@/components/marketing/PageParts";
import { heroParts } from "@/lib/marketing/answer-content";
import { PAGE_COVERS } from "@/lib/marketing/page-covers";
import { publicPortalCount, portalsLabel } from "@/lib/portals/integration-pages";
import { getPublicDynamicFeedPortals } from "@/lib/dynamic-feed-portals.functions";

const TITLE = "Despre Habitoo CRM — platformă pentru agenții imobiliare";
const DESCRIPTION =
  "Habitoo CRM este platforma agențiilor imobiliare din România pentru portofoliu, clienți și lead-uri: organizare, automatizare și control.";

export const Route = createFileRoute("/despre")({
  loader: () => getPublicDynamicFeedPortals(),
  head: () =>
    publicHead({
      path: "/despre",
      title: TITLE,
      description: DESCRIPTION,
      jsonLd: pageJsonLd({ path: "/despre", name: "Despre", description: DESCRIPTION, type: "AboutPage", about: "organization" }),
    }),
  component: AboutPage,
});

const pillars: Benefit[] = [
  {
    glyph: "sli",
    title: "Organizare",
    text: "Proprietăți, clienți, cereri, lead-uri și activități au fiecare locul lor și sunt legate între ele. Informația nu mai stă în telefoane, foi de calcul și conversații separate.",
  },
  {
    glyph: "habi",
    title: "Automatizare",
    text: "Matching-ul calculează potrivirile din criteriile deja introduse, istoricul lead-ului se scrie singur, iar agenda zilnică se construiește din activitățile programate.",
  },
  {
    glyph: "rap",
    title: "Control",
    text: "Dashboard pe rol, obiective pe agent, rapoarte și jurnal de audit. Administratorul vede întreaga agenție, agentul își vede propria activitate.",
  },
];

const steps = [
  {
    title: "Creezi agenția",
    text: "Îți faci contul, configurezi agenția și inviți colegii. Fiecare primește rolul potrivit: administrator sau agent.",
  },
  {
    title: "Aduci datele de lucru",
    text: "Adaugi proprietățile cu fotografii, contactele și cererile lor. Matching-ul începe să lucreze din prima cerere.",
  },
  {
    title: "Echipa lucrează zilnic în CRM",
    text: "Lead-uri în pipeline, vizionări în calendar, activități bifate, obiective urmărite. Rapoartele se construiesc din munca reală.",
  },
];

const trust: Benefit[] = [
  {
    glyph: "sca",
    title: "Date separate pentru fiecare agenție",
    text: "Fiecare agenție are propriul spațiu de lucru. Utilizatorii au acces doar la datele agenției din care fac parte, în funcție de rol.",
  },
  {
    glyph: "jur",
    title: "Trasabilitate",
    text: "Modificările importante rămân în jurnalul de audit, iar fiecare lead are un istoric complet al schimbărilor de etapă și al activităților.",
  },
  {
    glyph: "pin",
    title: "Construit pentru România",
    text: "Interfață în limba română, tipuri de proprietăți și tranzacții folosite pe piața locală, prețuri în euro sau lei și fluxuri gândite pentru felul în care lucrează agențiile de aici.",
  },
];

/** Textul de început al paginii; sub titlu ajunge prima propoziție, iar restul deschide secțiunea principiilor. */
const INTRO = "Habitoo CRM a pornit de la o observație simplă: agenții pierd tranzacții nu pentru că le lipsesc clienții sau proprietățile, ci pentru că informația despre ele este împrăștiată. Am construit un singur loc în care totul se leagă.";

function AboutPage() {
  const dynamic = Route.useLoaderData();
  const portalCount = publicPortalCount([]) + dynamic.length;
  const portalSuffix = portalsLabel(portalCount).replace(String(portalCount), "");
  return (
    <PublicPage>
      <PageHero
        path="/despre"
        title="Sistemul de lucru al agenției imobiliare moderne"
        text={INTRO}
        cover={<PageCover cover={PAGE_COVERS["/despre"]!} />}
      />
      <Benefits title="Organizare, automatizare și control pentru echipele imobiliare" text={[...heroParts("/despre", INTRO).rest, "Trei principii care stau în spatele fiecărui modul din Habitoo CRM."].join(" ")} items={pillars} />
      <Steps title="Trei pași până când echipa lucrează într-un singur sistem" glyph="age" items={steps} />
      <Split title="Cronologie">
        <ul className="sp-lines sp-lines--strong">
          <li>2026 — Lansarea Habitoo CRM.</li>
          <li>Portalurile integrate: <Link to="/integrari" className="sp-link"><CountUp value={portalCount} />{portalSuffix}</Link></li>
        </ul>
      </Split>
      <Benefits title="Construit cu atenție la date și la responsabilități" items={trust} />
      <EndBand
        title="Vrei să vezi cum ar arăta agenția ta în Habitoo CRM?"
        text="Creează agenția și adaugă primele proprietăți, sau programează o demonstrație în care parcurgem împreună fluxul complet."
      />
    </PublicPage>
  );
}
