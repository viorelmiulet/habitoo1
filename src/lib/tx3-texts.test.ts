// TX3 — perioada de probă în cuvinte românești, sumele abonamentului scrise la fel, textele despre promovările
// Imobiliare.ro și despre profilul public al agenției după ce face codul, și data „Actualizat” a paginilor schimbate.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLAN_KEYS, PLAN_PRICES, planAmountLabel, planAnnualBilledLabel, planPriceLabel } from "@/lib/plans";
import { SUBSCRIPTION_TERM_LABELS, subscriptionSummary, trialDaysLabel, trialTermDays } from "@/lib/subscription";
import { termLabel } from "@/lib/superadmin-todo";
import { subscriptionCell } from "@/lib/superadmin-agencies";
import { INTEGRATION_PAGES } from "@/lib/portals/integration-pages";
import { IMOBILIARE_CARD_PROMOTION_IDS } from "@/lib/portals/imobiliare/card-promotions";
import { imobiliarePromotion } from "@/lib/portals/imobiliare/promotions";
import { partnerAgenciesFaq, partnerListingRules } from "@/components/marketing/partner-agencies-content";
import { CONTENT_MODIFIED, IN1_DYNAMIC_SLUGS, IN1_REVISION, SLUG_PAGE_MODIFIED, TX1_REVISION, TX3_REVISION, contentModified } from "@/lib/marketing/content-revisions";
import { FEATURE_PAGES } from "@/lib/marketing/feature-pages";
import { publicHead } from "@/components/marketing/public-head";
import { buildStaticSitemapXml } from "@/lib/blog-discovery";

const source = (path: string) => readFileSync(path, "utf8");
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-30T08:00:00Z");

describe("sumele abonamentului", () => {
  it("se scriu „30 € + TVA pe lună” și „1.200 € + TVA pe an”, cu punct la mii și spațiu înainte de €", () => {
    expect(planAmountLabel(30, "lună")).toBe("30 € + TVA pe lună");
    expect(planAmountLabel(1200, "an")).toBe("1.200 € + TVA pe an");
    expect(planAmountLabel(12500, "an")).toBe("12.500 € + TVA pe an");
    expect(planAmountLabel(999, "lună")).toBe("999 € + TVA pe lună");
    expect(planAnnualBilledLabel(100)).toBe("Facturat anual: 1.200 € + TVA pe an");
  });
  it("valorile rămân cele din setări, la fiecare plan și termen", () => {
    for (const key of PLAN_KEYS) {
      const price = PLAN_PRICES[key];
      expect(planPriceLabel(key, "12m")).toBe(`${planAmountLabel(price.annualMonthly, "lună")}, facturat anual: ${planAmountLabel(price.annualMonthly * 12, "an")}`);
      if (price.monthly !== null) expect(planPriceLabel(key, "30d")).toBe(planAmountLabel(price.monthly, "lună"));
    }
    expect(PLAN_KEYS.map((key) => [PLAN_PRICES[key].monthly, PLAN_PRICES[key].annualMonthly * 12])).toEqual([[null, 60], [30, 180], [50, 300], [200, 1200]]);
  });
  it("pagina Abonament nu mai are alte scrieri ale sumelor și nu pune „+ TVA” de două ori", () => {
    const page = source("src/components/app/SubscriptionChoiceView.tsx");
    for (const old of ["/ lună", "/lună", "€/an", "total anual", "fixed.unit", "fixed.note"]) expect(page).not.toContain(old);
    expect(page).not.toMatch(/planPriceLabel\([^`]*\)\} \$\{PLAN_VAT_NOTE\}/);
    for (const file of ["src/routes/_authenticated/superadmin.agencies.$id.tsx", "src/lib/mobile-platform-admin.ts"]) expect(source(file)).not.toContain("PLAN_VAT_NOTE");
  });
});

describe("perioada de probă", () => {
  it("se scrie „1 zi de probă”, „14 zile de probă”, „30 de zile de probă”", () => {
    expect(trialDaysLabel(1)).toBe("1 zi de probă");
    expect(trialDaysLabel(14)).toBe("14 zile de probă");
    expect(trialDaysLabel(30)).toBe("30 de zile de probă");
    expect(trialDaysLabel(101)).toBe("101 zile de probă");
  });
  it("numărul vine din termenul agenției, nu dintr-un text scris de mână", () => {
    expect([trialTermDays("trial_14d"), trialTermDays("trial_30d"), trialTermDays("trial_90d"), trialTermDays("30d"), trialTermDays(null)]).toEqual([14, 30, 90, null, null]);
    expect(SUBSCRIPTION_TERM_LABELS.trial_14d).toBe("14 zile de probă");
    expect(SUBSCRIPTION_TERM_LABELS.trial_30d).toBe("30 de zile de probă");
    expect(SUBSCRIPTION_TERM_LABELS.trial_90d).toBe("Perioadă de probă (90 de zile)");
    expect([SUBSCRIPTION_TERM_LABELS["30d"], SUBSCRIPTION_TERM_LABELS["12m"]]).toEqual(["30 de zile", "12 luni"]);
  });
  it("formulările asemănătoare din administrare nu mai spun „Trial”", () => {
    expect(termLabel("trial_30d", true)).toBe("30 de zile de probă");
    expect(termLabel("12m", true)).toBe("12 luni de probă");
    expect(termLabel(null, true)).toBe("Perioadă de probă");
    expect(subscriptionCell("basic", "trial_14d", true)).toBe("Probă · 14 zile");
    expect(subscriptionCell("basic", "12m", false)).toBe("Basic · 12 luni");
    const running = subscriptionSummary({ subscription_expires_at: new Date(NOW + 3 * DAY).toISOString(), subscription_term: "trial_30d" }, NOW);
    expect(running).toMatchObject({ status: "trial", detail: "3 zile rămase" });
    expect(running.label).toMatch(/^Perioadă de probă până la /);
    expect(subscriptionSummary({ subscription_expires_at: new Date(NOW - DAY).toISOString(), is_trial: true }, NOW).label).toMatch(/^Perioadă de probă expirată la /);
    expect(subscriptionSummary({ subscription_expires_at: new Date(NOW + 3 * DAY).toISOString(), subscription_term: "30d" }, NOW).label).toMatch(/^Abonament până la /);
  });
  it("niciun text afișat nu mai conține cuvântul „Trial”", () => {
    const files = [
      "src/lib/subscription.ts", "src/lib/superadmin-todo.ts", "src/lib/superadmin-agencies.ts", "src/lib/labels.ts", "src/lib/mobile-platform.ts", "src/lib/mobile-platform-admin.ts",
      "src/routes/_authenticated/superadmin.stare-agentii.tsx", "src/components/superadmin/RegistrationRequestDetails.tsx", "src/components/superadmin/AgencyStatsTable.tsx",
      "expo/lib/sample-platform-admin.ts",
    ];
    // Un text afișat: între ghilimele sau accente, „Trial” ca vorbă întreagă ori „în trial”.
    for (const file of files) expect(source(file), file).not.toMatch(/["`>][^"`<\n]*(\bTrial\b|în trial|\/ trial)[^"`<\n]*["`<]/);
  });
});

describe("Imobiliare.ro: promovările", () => {
  const page = INTEGRATION_PAGES.find((p) => p.slug === "imobiliare-ro");
  const notes = (page?.notes ?? []).join(" ");
  it("pagina numește exact promovările pe care le are cardul din platformă", () => {
    expect(IMOBILIARE_CARD_PROMOTION_IDS).toEqual(["promo", "tl", "tls", "bonus", "pole_position", "promote_imoradar", "energy"]);
    for (const id of IMOBILIARE_CARD_PROMOTION_IDS) {
      const label = imobiliarePromotion(id)?.label ?? "";
      expect(label).not.toBe("");
      expect(notes, label).toContain(label.replace("Puncte Energy", "punctele Energy"));
    }
    // Cele care nu se pot porni de pe card nu sunt promise.
    for (const absent of ["Proprietăți similare", "Proprietățile lunii", "Starter"]) expect(notes).not.toContain(absent);
  });
  it("spune ce rămâne în contul de pe portal și nu mai spune că promovările se fac doar acolo", () => {
    expect(notes).toContain("Habitoo nu cumpără nimic: abonamentul și locurile de promovare se cumpără din contul de pe portal");
    expect(notes).toContain("open house-ul");
    expect(notes).toContain("Pe un anunț deja publicat, bifele se aplică imediat");
    expect(notes).not.toContain("Promovările plătite și open house-ul se gestionează din contul de pe portal.");
  });
});

describe("Agenții partenere: profilul public", () => {
  const texts = [...partnerListingRules.map((r) => `${r.title} ${r.text}`), ...partnerAgenciesFaq.map((f) => `${f.q} ${f.a}`)].join(" ");
  it("pagina publică a agenției nu are listă de agenți, deci nici textul nu o promite", () => {
    const profile = source("src/routes/agentii.$slug.tsx");
    expect(profile).not.toMatch(/agents|public_agency_agent_list|listAgents/i);
    expect(profile).toContain("ProfileOfferList");
    expect(source("src/routes/agentii.$slug_.$agent.tsx")).toContain("statusCode: 301");
    for (const old of ["lista agenților publici", "agenții publici", "Profil public pe site", "opțională"]) expect(texts).not.toContain(old);
    expect(texts).toContain("Pagina nu are o listă de agenți");
  });
  it("datele de contact sunt descrise cum apar: pe profil, cât timp contul este activ", () => {
    const profile = source("src/routes/agentii.$slug.tsx");
    for (const shown of ["agency.phone", "agency.email", "agency.website", "agency.description"]) expect(profile).toContain(shown);
    expect(texts).toContain("apar telefonul, emailul și site-ul agenției, dacă sunt completate, cât timp contul este activ");
    expect(texts).not.toContain("nu afișăm telefonul");
    expect(texts).toContain("Conturile demonstrative");
  });
});

describe("data „Actualizat”", () => {
  it("se schimbă numai pe paginile cu text schimbat la TX1 și acum", () => {
    expect([TX1_REVISION, TX3_REVISION]).toEqual(["2026-12-29", "2026-12-30"]);
    for (const path of ["/functionalitati", "/dezvoltatori", "/aplicatie-mobila", "/comparatie", "/alternative", "/termeni", "/anunturi-proprietari", "/analiza-comparativa-de-piata", "/functionalitati/proprietati", "/integrari/storia"]) expect(contentModified(path), path).toBe(TX1_REVISION);
    for (const path of ["/agentii"]) expect(contentModified(path), path).toBe(TX3_REVISION);
    // IN1: lista /integrari, pagina nouă Vrexa.ro și paginile cu activarea corectată.
    for (const path of ["/integrari", "/integrari/vrexa", "/integrari/imo24", "/integrari/zonata", "/integrari/imopedia", "/integrari/imobiliare-ro", "/integrari/homepitch", "/integrari/vind-ro", "/integrari/cauta-ro", "/integrari/propri-ro", "/integrari/vand-ro"]) expect(contentModified(path), path).toBe(IN1_REVISION);
    expect(Object.entries({ ...CONTENT_MODIFIED, ...SLUG_PAGE_MODIFIED }).filter(([, date]) => date === TX3_REVISION).map(([path]) => path).sort()).toEqual(["/", "/agentii", "/comparatie/cost-crm-pe-agentie-vs-pe-agent", "/intrebari-frecvente", "/preturi"]); // cu paginile de la TX4
  });
  it("paginile neatinse își păstrează data", () => {
    expect(contentModified("/despre")).toBe("2026-09-27");
    expect(contentModified("/dictionar-imobiliar")).toBe("2026-12-26");
    for (const path of ["/contact", "/import-proprietati", "/colaborare-intre-agentii", "/comisioane-agenti-imobiliari", "/extensie-chrome", "/functionalitati/ansambluri-rezidentiale", "/functionalitati/echipa-si-roluri", "/integrari/imove", "/integrari/catalog-facebook", "/integrari/mvaimobiliare", "/integrari/portal-adaugat-din-superadmin"]) expect(contentModified(path), path).toBe("2026-11-17");
  });
  it("fiecare adresă din lista paginilor schimbate există", () => {
    const known = new Set([...FEATURE_PAGES.map((p) => `/functionalitati/${p.slug}`), ...INTEGRATION_PAGES.map((p) => `/integrari/${p.slug}`)]);
    // IN1: portalurile adăugate din SuperAdmin au pagină numai cât sunt publice în baza de date, nu în registrul din cod.
    const dynamic = new Set(IN1_DYNAMIC_SLUGS.map((slug) => `/integrari/${slug}`));
    for (const path of Object.keys(SLUG_PAGE_MODIFIED)) expect(known.has(path) || dynamic.has(path), path).toBe(true);
  });
  it("textul, datele structurate și sitemap-ul au aceeași dată", () => {
    for (const path of ["/agentii", "/integrari/imobiliare-ro", "/preturi"]) {
      const date = contentModified(path);
      const head = publicHead({ path, title: "Titlu de probă pentru pagină", description: "Descriere de probă pentru pagină." });
      const graph = JSON.parse(head.scripts[0]?.children ?? "{}")["@graph"] as Record<string, unknown>[];
      expect(graph.find((node) => node["@type"] === "WebPage")?.["dateModified"], path).toBe(date);
      expect(buildStaticSitemapXml(true)).toContain(`${path}</loc>\n    <lastmod>${date}</lastmod>`);
    }
    // Data afișată în pagină vine din aceeași funcție.
    for (const file of ["src/components/marketing/PageParts.tsx", "src/components/marketing/PublicAnswer.tsx", "src/components/marketing/public-head.ts"]) expect(source(file)).toContain("contentModified");
  });
});
