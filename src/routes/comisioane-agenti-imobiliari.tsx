import { createFileRoute } from "@tanstack/react-router";
import { ModulePageView } from "@/components/marketing/ModulePageView";
import { publicHead, SITE_URL } from "@/components/marketing/public-head";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { faqPageJsonLd } from "@/components/marketing/FaqSection";
import { publicPagePhotos } from "@/components/marketing/public-page-photos";
import {
  PUBLIC_COMMISSIONS_PATH,
  PUBLIC_COMMISSIONS_TITLE,
  PUBLIC_COMMISSIONS_DESCRIPTION,
  commissionsSections,
  commissionsLimitations,
  commissionsFaq,
} from "@/components/marketing/commissions-content";

export const Route = createFileRoute("/comisioane-agenti-imobiliari")({
  head: () => publicHead({
    path: PUBLIC_COMMISSIONS_PATH,
    title: PUBLIC_COMMISSIONS_TITLE,
    description: PUBLIC_COMMISSIONS_DESCRIPTION,
    ogImage: publicPagePhotos.commissions.ogImage,
    jsonLd: [
      ...pageJsonLd({ path: PUBLIC_COMMISSIONS_PATH, name: "Evidența comisioanelor", description: PUBLIC_COMMISSIONS_DESCRIPTION }),
      {
        ...faqPageJsonLd(commissionsFaq),
        "@id": `${SITE_URL}${PUBLIC_COMMISSIONS_PATH}#faq`,
        isPartOf: { "@id": `${SITE_URL}${PUBLIC_COMMISSIONS_PATH}#webpage` },
      },
    ],
  }),
  component: PublicCommissionsPage,
});

const GLYPHS = ["com", "usr", "bel", "con", "rap", "abo", "jur", "sca"] as const;
const LEAD = "Fiecare tranzacție are comisionul ei: cât încasează agenția, cât revine agentului, cine plătește și dacă banii au intrat. Rapoartele și exporturile folosesc cursul BNR din ziua tranzacției.";

function PublicCommissionsPage() {
  return (
    <ModulePageView
      path={PUBLIC_COMMISSIONS_PATH}
      name="Comisioane"
      title="Evidența comisioanelor pentru agenții imobiliare"
      lead={LEAD}
      benefits={commissionsSections.map((section, index) => ({ glyph: GLYPHS[index] ?? "com", title: section.title, text: section.text }))}
      limitsTitle="Ce nu face modulul de comisioane"
      limits={commissionsLimitations}
      faq={commissionsFaq}
      links={[
        { href: "/functionalitati", label: "Funcționalități" },
        { href: "/colaborare-intre-agentii", label: "Colaborare între agenții" },
        { href: "/preturi", label: "Prețuri" },
      ]}
    />
  );
}
