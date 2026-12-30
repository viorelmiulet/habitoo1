import { createFileRoute } from "@tanstack/react-router";
import { ModulePageView } from "@/components/marketing/ModulePageView";
import { publicHead, SITE_URL } from "@/components/marketing/public-head";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { faqPageJsonLd } from "@/components/marketing/FaqSection";
import { publicPagePhotos } from "@/components/marketing/public-page-photos";
import {
  PUBLIC_PROPERTY_IMPORT_PATH,
  PUBLIC_PROPERTY_IMPORT_TITLE,
  PUBLIC_PROPERTY_IMPORT_DESCRIPTION,
  propertyImportSections,
  propertyImportLimitations,
  propertyImportFaq,
} from "@/components/marketing/property-import-content";

export const Route = createFileRoute("/import-proprietati")({
  head: () => publicHead({
    path: PUBLIC_PROPERTY_IMPORT_PATH,
    title: PUBLIC_PROPERTY_IMPORT_TITLE,
    description: PUBLIC_PROPERTY_IMPORT_DESCRIPTION,
    ogImage: publicPagePhotos.propertyImport.ogImage,
    jsonLd: [
      ...pageJsonLd({ path: PUBLIC_PROPERTY_IMPORT_PATH, name: "Import proprietăți", description: PUBLIC_PROPERTY_IMPORT_DESCRIPTION }),
      {
        ...faqPageJsonLd(propertyImportFaq),
        "@id": `${SITE_URL}${PUBLIC_PROPERTY_IMPORT_PATH}#faq`,
        isPartOf: { "@id": `${SITE_URL}${PUBLIC_PROPERTY_IMPORT_PATH}#webpage` },
      },
    ],
  }),
  component: PublicPropertyImportPage,
});

const GLYPHS = ["web", "pro", "sca", "own", "usr", "act"] as const;
const LEAD = "Proprietățile din IMMOFLUX intră în Habitoo cu fotografii, caracteristici și locație, iar anunțurile de la proprietari ajung în portofoliu cu acordul acestora. Fără dubluri și fără publicare automată pe portaluri.";

function PublicPropertyImportPage() {
  return (
    <ModulePageView
      path={PUBLIC_PROPERTY_IMPORT_PATH}
      name="Import proprietăți"
      title="Mută-ți proprietățile în Habitoo din alt CRM"
      lead={LEAD}
      benefits={propertyImportSections.map((section, index) => ({ glyph: GLYPHS[index] ?? "web", title: section.title, text: section.text }))}
      limitsTitle="Ce nu face importul"
      limits={propertyImportLimitations}
      faq={propertyImportFaq}
      links={[
        { href: "/functionalitati", label: "Funcționalități" },
        { href: "/anunturi-proprietari", label: "Anunțuri de la proprietari" },
        { href: "/preturi", label: "Prețuri" },
        { href: "/alternative", label: "Cum treci la Habitoo" },
      ]}
    />
  );
}
