import { displayLocality } from "@/lib/locality-name";
import { publicHead } from "@/components/marketing/public-head";
import type { loadAgencyPage } from "@/lib/public-profiles.server";
import { agencyIndexable, agencyJsonLd, agencyPagePath, PROFILE_OFFERS_PAGE_SIZE } from "./agency-seo";

type AgencyPageData = NonNullable<Awaited<ReturnType<typeof loadAgencyPage>>>;

/**
 * Head of /agentii/<slug>. Later pages of offers are indexable with their own canonical (?pagina=N), so every offer has a crawlable internal link;
 * a profile that is not indexable (no offers, no current access) stays out of the index but its links are followed.
 */
export function agencyPageHead(agency: AgencyPageData["agency"], offers: AgencyPageData["offers"]) {
  const where = agency.city ? ` din ${displayLocality(agency.city)}` : "";
  const suffix = offers.page > 1 ? ` – pagina ${offers.page}` : "";
  const description = agency.metaDescription ?? agency.description?.slice(0, 160) ?? `Ofertele imobiliare ale agenției ${agency.name}${where}.`;
  return publicHead({
    path: agencyPagePath(agency.slug, offers.page),
    title: `${agency.name}${where} — oferte imobiliare | Habitoo${suffix}`,
    description: `${suffix ? description.replace(/[\s.!?…]+$/, "") : description}${suffix}`,
    ...(agencyIndexable(agency) ? {} : { noindex: "follow" as const }),
    jsonLd: agencyJsonLd(agency, offers.items, (offers.page - 1) * PROFILE_OFFERS_PAGE_SIZE),
  });
}
