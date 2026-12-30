import { createFileRoute } from "@tanstack/react-router";
import { ModulePageView } from "@/components/marketing/ModulePageView";
import { publicHead, SITE_URL } from "@/components/marketing/public-head";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { faqPageJsonLd } from "@/components/marketing/FaqSection";
import {
  PUBLIC_COLLABORATION_PATH,
  PUBLIC_COLLABORATION_TITLE,
  PUBLIC_COLLABORATION_DESCRIPTION,
  collaborationSections,
  collaborationLimitations,
  collaborationFaq,
} from "@/components/marketing/collaboration-content";

export const Route = createFileRoute("/colaborare-intre-agentii")({
  head: () => publicHead({
    path: PUBLIC_COLLABORATION_PATH,
    title: PUBLIC_COLLABORATION_TITLE,
    description: PUBLIC_COLLABORATION_DESCRIPTION,
    jsonLd: [
      ...pageJsonLd({ path: PUBLIC_COLLABORATION_PATH, name: "Colaborare între agenții", description: PUBLIC_COLLABORATION_DESCRIPTION }),
      {
        ...faqPageJsonLd(collaborationFaq),
        "@id": `${SITE_URL}${PUBLIC_COLLABORATION_PATH}#faq`,
        isPartOf: { "@id": `${SITE_URL}${PUBLIC_COLLABORATION_PATH}#webpage` },
      },
    ],
  }),
  component: PublicCollaborationPage,
});

const GLYPHS = ["col", "sca", "cer", "tic"] as const;
const LEAD = "Agențiile din Habitoo își pot deschide proprietățile către alte agenții din platformă. Tu alegi ce proprietăți oferi și ce comision dai, iar agenția parteneră vine cu clientul. Datele proprietarului și notele interne nu ies din agenția ta.";

function PublicCollaborationPage() {
  return (
    <ModulePageView
      path={PUBLIC_COLLABORATION_PATH}
      name="Colaborare între agenții"
      title="Colaborare între agenții: proprietăți comune, clienți proprii, comision stabilit de tine"
      lead={LEAD}
      benefits={[
        ...collaborationSections.map((section, index) => ({ glyph: GLYPHS[index] ?? "col", title: section.title, text: section.text })),
        {
          glyph: "acp" as const,
          title: "Colaborarea și ACP",
          text: <>Ofertele deschise colaborării de partenerii tăi pot intra ca sursă în analiza comparativă de piață, alături de proprietățile agenției și ofertele de piață. <a href="/analiza-comparativa-de-piata" className="sp-link">Analiză comparativă de piață</a></>,
        },
        { glyph: "age" as const, title: "Cine participă", text: "Agențiile Habitoo cu cont activ sau în perioada de probă, care au colaborarea pornită în Setări → Agenție. O agenție care o oprește nu își mai arată proprietățile și nici nu vede ofertele celorlalte." },
      ]}
      limitsTitle="Ce nu face colaborarea"
      limits={collaborationLimitations}
      faq={collaborationFaq}
      links={[
        { href: "/analiza-comparativa-de-piata", label: "Analiză comparativă de piață" },
        { href: "/anunturi-proprietari", label: "Anunțuri de la proprietari" },
        { href: "/preturi", label: "Prețuri" },
      ]}
    />
  );
}
