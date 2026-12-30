import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { PublicLayout } from "@/components/marketing/PublicLayout";
import { publicHead } from "@/components/marketing/public-head";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { faqPageJsonLd } from "@/components/marketing/FaqSection";
import { Container, Section } from "@/components/marketing/Section";
import { ModulePageView } from "@/components/marketing/ModulePageView";
import { OWNER_LISTINGS_PATH, OWNER_LISTINGS_TITLE, OWNER_LISTINGS_DESCRIPTION, ownerStatisticsText, ownerListingsFaq } from "@/components/marketing/owner-listings-content";
import { getPublicOwnerStatistics } from "@/lib/public-owner-listings.functions";

const statisticsQuery = queryOptions({
  queryKey: ["public-owner-statistics"],
  queryFn: () => getPublicOwnerStatistics(),
  staleTime: 0,
});

export const Route = createFileRoute("/anunturi-proprietari")({
  loader: ({ context }) => context.queryClient.ensureQueryData(statisticsQuery),
  head: ({ loaderData }) => publicHead({
    path: OWNER_LISTINGS_PATH,
    title: OWNER_LISTINGS_TITLE,
    description: OWNER_LISTINGS_DESCRIPTION,
    jsonLd: [
      ...pageJsonLd({ path: OWNER_LISTINGS_PATH, name: "Anunțuri de la proprietari", description: OWNER_LISTINGS_DESCRIPTION }),
      ...(loaderData ? [{ ...faqPageJsonLd(ownerListingsFaq(ownerStatisticsText(loaderData.statistics, loaderData.observedAt))), "@id": "https://www.habitoo.ro/anunturi-proprietari#faq", isPartOf: { "@id": "https://www.habitoo.ro/anunturi-proprietari#webpage" } }] : []),
    ],
  }),
  component: OwnerListingsPage,
  errorComponent: () => <PublicLayout><Section><Container><p role="alert">Cifrele publice nu au putut fi încărcate. Te rugăm să reîncerci.</p></Container></Section></PublicLayout>,
  notFoundComponent: () => <PublicLayout><Section><Container><p>Pagina nu este disponibilă.</p></Container></Section></PublicLayout>,
});

const sections = [
  { title: "Cum găsești anunțurile din zona ta", text: "Cauți județul și localitatea după nume. Zonele le alegi pe mai multe deodată, iar la București sunt grupate pe sectoare. Restul filtrelor: tip, camere, preț, suprafață. Anunțurile din toate sursele apar amestecate, cele mai noi primele." },
  { title: "Cum ajunge un anunț în portofoliul tău", text: "Apeși „Importă în portofoliu” și confirmi că ai acordul proprietarului. Proprietatea apare ca ciornă, cu descrierea, detaliile și pozele. În notițele interne rămân linkul original și confirmarea acordului, cu agentul și ora. Nu se publică nimic automat, iar un anunț importat a doua oară nu creează dublură." },
  { title: "Comentarii între agenți", text: "Agenții din agențiile active pot lăsa comentarii la un anunț, de exemplu „proprietarul a vândut” sau „lucrează deja cu o agenție”, ca să nu suni degeaba." },
  { title: "Argus, pentru agențiile cu abonament", text: "Agențiile care au abonament Argus îl pot conecta și caută live în datele Argus, într-un tab separat. Telefonul se cere doar când apeși „Arată telefon”." },
];

const limitations = [
  "Nu garantează că fiecare anunț e de la proprietar: anunțurile recunoscute ca fiind de agenție sunt scoase, dar recunoașterea nu e perfectă.",
  "La majoritatea anunțurilor nu afișează telefonul proprietarului.",
  "Nu contactează proprietarii în locul tău.",
  "Anunțurile care nu mai sunt actualizate dispar după 60 de zile.",
  "Unele poze pot avea filigranul portalului de origine.",
  "Nu importă și nu publică nimic fără confirmarea ta.",
];

const GLYPHS = ["cer", "pro", "tic", "api"] as const;
const SOURCES_TITLE = "De unde vin anunțurile";
const SOURCES_TEXT = "Din Storia, OLX, Romimo (Publi24), Imoradar24 (care include anunțuri de pe Imobiliare.ro și alte site-uri), Anuntul.ro și HomeZZ. Lista se actualizează la fiecare 30 de minute pentru majoritatea surselor.";
const LEAD = "Habitoo adună automat anunțurile publicate de proprietari pe portalurile imobiliare și le pune într-o listă comună, filtrabilă pe județ, oraș și cartier. Agentul vede ce e nou în zona lui fără să deschidă șase site-uri.";

function OwnerListingsPage() {
  const { data } = useSuspenseQuery(statisticsQuery);
  const statisticsText = ownerStatisticsText(data.statistics, data.observedAt);
  return (
    <ModulePageView
      path={OWNER_LISTINGS_PATH}
      name="Anunțuri de la proprietari"
      title="Anunțurile de la proprietari din șase portaluri, într-o singură listă"
      lead={LEAD}
      benefits={[{ glyph: "own", title: SOURCES_TITLE, text: SOURCES_TEXT }, ...sections.map((section, index) => ({ glyph: GLYPHS[index] ?? "own", title: section.title, text: section.text }))]}
      benefitsExtra={<p className="sp-fact">{statisticsText}</p>}
      limitsTitle="Ce nu face modulul"
      limits={limitations}
      faq={ownerListingsFaq(statisticsText)}
      links={[{ href: "/integrari", label: "Integrări" }, { href: "/preturi", label: "Prețuri" }, { href: "/intrebari-frecvente", label: "Întrebări frecvente" }]}
    />
  );
}
