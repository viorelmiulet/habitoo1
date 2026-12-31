import { PLAN_KEYS, PLAN_LABELS, PLAN_PRICES, annualBilledPrice, publicPlanSeats, type PlanKey } from "@/lib/marketing/plan-copy";
import { planAnnualTotal } from "@/lib/plans";
import { SITE_NAME, SITE_URL, LEGAL_NAME, COMPANY_TAX_ID, COMPANY_REGISTER_ID, GOOGLE_PROFILE_URL, SOCIAL_CHANNELS } from "./public-identity";
import { CHROME_EXTENSION_URL } from "./chrome-extension-content";
import { ANDROID_APP_URL } from "./mobile-app-content";
import appScreenshot from "@/assets/mobile-app/aplicatie-habitoo-azi.webp.asset.json";
export { FACEBOOK_URL, INSTAGRAM_URL, TIKTOK_URL, GOOGLE_PROFILE_URL, SOCIAL_CHANNELS, socialChannelLabel } from "./public-identity";
import { CONTACT_EMAIL, CONTACT_PHONE } from "./public-identity";
export { CONTACT_EMAIL, CONTACT_PHONE, CONTACT_PHONE_DISPLAY, WHATSAPP_URL } from "./public-identity";

/** Identități comune cu aceleași @id pe toate paginile publice. */
export const ORG_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;
export const SOFTWARE_ID = `${SITE_URL}/#software`;
export const SERVICE_ID = `${SITE_URL}/#service`;

const CTX = "https://schema.org";
type Ld = Record<string, unknown>;

export function homeIdentityJsonLd(description: string): Ld[] {
  return [
    {
      "@context": CTX,
      "@type": "Organization",
      "@id": ORG_ID,
      name: SITE_NAME,
      alternateName: "Habitoo",
      legalName: LEGAL_NAME,
      taxID: COMPANY_TAX_ID,
      identifier: { "@type": "PropertyValue", propertyID: "Registrul Comerțului", value: COMPANY_REGISTER_ID },
      address: { "@type": "PostalAddress", addressLocality: "Dudu, comuna Chiajna", addressRegion: "Ilfov", addressCountry: "RO" },
      url: `${SITE_URL}/`,
      logo: { "@type": "ImageObject", url: `${SITE_URL}/assets/habitoo-logo.png`, width: 600, height: 286 },
      areaServed: { "@type": "Country", name: "România" },
      sameAs: [...SOCIAL_CHANNELS.map((c) => c.url), GOOGLE_PROFILE_URL, CHROME_EXTENSION_URL, ANDROID_APP_URL],
      contactPoint: {
        "@type": "ContactPoint",
        contactType: "customer support",
        email: CONTACT_EMAIL,
        telephone: CONTACT_PHONE,
        availableLanguage: "ro",
      },
    },
    {
      "@context": CTX,
      "@type": "WebSite",
      "@id": WEBSITE_ID,
      name: SITE_NAME,
      url: `${SITE_URL}/`,
      inLanguage: "ro",
      publisher: { "@id": ORG_ID },
    },
    {
      "@context": CTX,
      "@type": "Service",
      "@id": SERVICE_ID,
      name: "CRM imobiliar pentru agenții imobiliare",
      provider: { "@id": ORG_ID },
      serviceType: "CRM imobiliar",
      areaServed: { "@type": "Country", name: "România" },
      audience: { "@type": "Audience", audienceType: "agenții și agenți imobiliari" },
      knowsAbout: ["CRM imobiliar", "publicare pe portaluri imobiliare", "anunțuri de la proprietari", "analiză comparativă de piață", "colaborare între agenții", "comisioane agenți"],
      isRelatedTo: { "@id": SOFTWARE_ID },
    },
    {
      "@context": CTX,
      "@type": "SoftwareApplication",
      "@id": SOFTWARE_ID,
      name: SITE_NAME,
      url: `${SITE_URL}/`,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web, Android",
      inLanguage: "ro",
      description,
      featureList: ["Proprietăți", "Clienți și cereri", "Lead-uri", "Potriviri automate", "Publicare pe portaluri", "Ansambluri rezidențiale", "Colaborare între agenții", "Contracte", "Comisioane", "Analiză comparativă de piață", "Rapoarte"],
      softwareHelp: { "@type": "CreativeWork", url: `${SITE_URL}/intrebari-frecvente` },
      // Captura publică de pe /aplicatie-mobila (ecranul „Azi”, cu date demonstrative).
      screenshot: { "@type": "ImageObject", url: `${SITE_URL}${appScreenshot.url}`, width: 540, height: 960 },
      publisher: { "@id": ORG_ID },
      offers: planOffersJsonLd().offers,
    },
  ];
}

/** Merge repeated identities while preserving each page's own schema nodes. */
/** Flattens nested arrays and embedded `@graph` wrappers into plain graph nodes. */
export function flattenGraphNodes(input: unknown): Ld[] {
  if (Array.isArray(input)) return input.flatMap(flattenGraphNodes);
  if (!input || typeof input !== "object") return [];
  const node = input as Ld;
  if (Array.isArray(node["@graph"]) && !node["@type"]) return flattenGraphNodes(node["@graph"]);
  return [node];
}

export function publicGraphJsonLd(pageNodes?: Ld | Ld[]): Ld {
  const nodes = homeIdentityJsonLd("CRM imobiliar pentru agențiile și agenții imobiliari din România.");
  for (const node of flattenGraphNodes(pageNodes)) {
    const existing = node["@id"] ? nodes.findIndex((item) => item["@id"] === node["@id"]) : -1;
    if (existing >= 0) nodes[existing] = { ...nodes[existing], ...node };
    else nodes.push(node);
  }
  return { "@context": CTX, "@graph": nodes.map(({ "@context": _context, ...node }) => node) };
}

export const PLAN_ORDER: PlanKey[] = [...PLAN_KEYS];

/** Prețul de bază al planului: pe lună, iar la un plan numai cu plată anuală (Solo) prețul pe an. */
export function planOfferPrice(key: PlanKey): { price: number; unitText: "MONTH" | "YEAR" } {
  const monthly = PLAN_PRICES[key].monthly;
  return monthly === null ? { price: planAnnualTotal(key), unitText: "YEAR" } : { price: monthly, unitText: "MONTH" };
}

function planDescription(key: PlanKey): string {
  // Un plan numai anual spune aceleași cifre ca pe card: pe lună, facturat anual, totalul pe an.
  if (planOfferPrice(key).unitText === "YEAR") return `Planul ${PLAN_LABELS[key]} Habitoo CRM, ${publicPlanSeats(key)}, ${annualBilledPrice(key)}.`;
  return `Planul ${PLAN_LABELS[key]} Habitoo CRM, ${publicPlanSeats(key)}, facturat ${planOfferPrice(key).unitText === "YEAR" ? "anual" : "lunar"}.`;
}

/** Ofertele din aceeași sursă (PLAN_PRICES) ca tabelul de prețuri. */
export function planOffersJsonLd(): Ld {
  return {
    "@context": CTX,
    "@id": SOFTWARE_ID,
    "@type": "SoftwareApplication",
    offers: PLAN_ORDER.map((key) => ({
      "@type": "Offer",
      name: PLAN_LABELS[key],
      price: planOfferPrice(key).price,
      priceCurrency: "EUR",
      url: `${SITE_URL}/preturi`,
      description: planDescription(key),
      priceSpecification: {
        "@type": "UnitPriceSpecification",
        price: planOfferPrice(key).price,
        priceCurrency: "EUR",
        unitText: planOfferPrice(key).unitText,
        valueAddedTaxIncluded: false,
      },
    })),
  };
}

export function breadcrumbJsonLd(path: string, name: string): Ld {
  return {
    "@context": CTX,
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Acasă", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name, item: `${SITE_URL}${path}` },
    ],
  };
}

type PageType = "WebPage" | "AboutPage" | "ContactPage";

/** Pagină + breadcrumb, legate de identitatea comună prin @id. */
export function pageJsonLd(opts: {
  path: string;
  name: string;
  description: string;
  type?: PageType;
  about?: "software" | "organization";
}): Ld[] {
  const url = `${SITE_URL}${opts.path}`;
  return [
    {
      "@context": CTX,
      "@type": opts.type ?? "WebPage",
      "@id": `${url}#webpage`,
      url,
      name: opts.name,
      description: opts.description,
      inLanguage: "ro",
      isPartOf: { "@id": WEBSITE_ID },
      about: { "@id": opts.about === "organization" ? ORG_ID : SOFTWARE_ID },
    },
    breadcrumbJsonLd(opts.path, opts.name),
  ];
}
