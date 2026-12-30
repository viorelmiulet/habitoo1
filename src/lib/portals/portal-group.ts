import type { PortalGroup } from "@/lib/marketing/page-covers";
import { integrationFeatures, type IntegrationPage } from "./integration-pages";

/** Grupul unui portal pe site-ul public: reclame (catalogul Facebook), publicare directă sau preluare automată. */
export function portalGroup(page: IntegrationPage): PortalGroup {
  if (page.portalId === "facebook_catalog") return "ads";
  return integrationFeatures(page).direct ? "direct" : "feed";
}

/** Titlurile scurte ale pașilor din „Cum lucrezi”, în ordinea paragrafelor `dailyWork` ale paginii. */
export function dailyWorkTitles(page: IntegrationPage): string[] {
  const group = portalGroup(page);
  const second = group === "ads" ? "Alegi anunțurile" : group === "direct" ? "Bifezi și publici" : "Bifezi portalul";
  return ["Introduci o singură dată", second, "Schimbi doar statusul"].slice(0, page.dailyWork.length);
}
