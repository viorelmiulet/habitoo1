import { createFileRoute } from "@tanstack/react-router";
import { publicHead, SITE_URL } from "@/components/marketing/public-head";
import { ORG_ID, pageJsonLd } from "@/components/marketing/structured-data";
import { faqPageJsonLd } from "@/components/marketing/FaqSection";
import { MobileAppPage } from "@/components/marketing/MobileAppPage";
import {
  MOBILE_APP_DESCRIPTION, MOBILE_APP_META_TITLE, MOBILE_APP_PATH, MOBILE_APP_TITLE, mobileAppFaq, mobileAppJsonLd,
} from "@/components/marketing/mobile-app-content";

export const Route = createFileRoute("/aplicatie-mobila")({
  head: () => publicHead({
    path: MOBILE_APP_PATH,
    title: MOBILE_APP_META_TITLE,
    description: MOBILE_APP_DESCRIPTION,
    jsonLd: [
      ...pageJsonLd({ path: MOBILE_APP_PATH, name: MOBILE_APP_TITLE, description: MOBILE_APP_DESCRIPTION }),
      { ...faqPageJsonLd(mobileAppFaq), "@id": `${SITE_URL}${MOBILE_APP_PATH}#faq`, isPartOf: { "@id": `${SITE_URL}${MOBILE_APP_PATH}#webpage` } },
      mobileAppJsonLd(SITE_URL, ORG_ID),
    ],
  }),
  component: MobileAppPage,
});
