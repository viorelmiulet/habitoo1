// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (orig) => {
  const actual = await orig<typeof import("@tanstack/react-router")>();
  const Link = ({ children, to, params, search: _s, hash: _h, ...rest }: Record<string, unknown>) => {
    const href = Object.entries((params ?? {}) as Record<string, string>).reduce((path, [key, value]) => path.replace(`$${key}`, value), String(to));
    return <a href={href} {...rest}>{children as never}</a>;
  };
  return { ...actual, Link, useLocation: () => ({ pathname: "/" }), useNavigate: () => () => undefined };
});
vi.mock("@tanstack/react-query", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-query")>()),
  useSuspenseQuery: () => ({ data: { statistics: null, observedAt: "2026-12-30T00:00:00Z" } }),
}));
vi.mock("@/components/marketing/CrmLink", () => ({ CrmLink: ({ children, to, className }: { children: unknown; to: string; className?: string }) => <a href={to} className={className}>{children as never}</a> }));
vi.mock("@/components/marketing/PublicLayout", () => ({ PublicLayout: ({ children }: { children: unknown }) => <main>{children as never}</main> }));

import { FeaturePageView } from "@/components/marketing/FeaturePageView";
import { IntegrationPageView } from "@/components/marketing/IntegrationPageView";
import { MOBILE_APP_HERO_NOTE } from "@/components/marketing/mobile-app-content";
import { HERO_LEAD_MAX, HERO_LEAD_SENTENCES, HERO_LEADS, MAIN_ANSWERS, conciseAnswer, heroParts, leadParts } from "@/lib/marketing/answer-content";
import { ALTERNATIVE_PAGE, COMPARISON_HUB, COST_CALCULATOR } from "@/lib/marketing/comparison-content";
import { FEATURE_PAGES } from "@/lib/marketing/feature-pages";
import { buildLlmsFullTxt } from "@/lib/marketing/llms-full";
import { PRICING_HERO_MODEL, PRICING_HERO_MODEL_HOLDS, PRICING_HERO_TEXT, PRICING_MAIN_ANSWER } from "@/lib/marketing/plan-copy";
import { splitSentences } from "@/lib/marketing/sentences";
import { DYNAMIC_INTEGRATION_PAGES, INTEGRATION_PAGES, portalsLabel, publicPortalCount } from "@/lib/portals/integration-pages";

type RouteModule = { Route: { options: { component?: unknown }; useLoaderData?: () => unknown; useSearch?: () => unknown } };
type Page = (() => React.JSX.Element) & { preload?: () => Promise<unknown> };

/** Paginile din sitemap cu titlu mare și copertă, fără articole și fără paginile agențiilor; paginile cu `$slug` sunt mai jos. */
const ROUTES: Record<string, { load: () => Promise<RouteModule>; data?: unknown }> = {
  "/functionalitati": { load: () => import("@/routes/functionalitati") },
  "/anunturi-proprietari": { load: () => import("@/routes/anunturi-proprietari") },
  "/analiza-comparativa-de-piata": { load: () => import("@/routes/analiza-comparativa-de-piata") },
  "/colaborare-intre-agentii": { load: () => import("@/routes/colaborare-intre-agentii") },
  "/comisioane-agenti-imobiliari": { load: () => import("@/routes/comisioane-agenti-imobiliari") },
  "/import-proprietati": { load: () => import("@/routes/import-proprietati") },
  "/preturi": { load: () => import("@/routes/preturi") },
  "/despre": { load: () => import("@/routes/despre") },
  "/contact": { load: () => import("@/routes/contact") },
  "/integrari": { load: () => import("@/routes/integrari") },
  "/extensie-chrome": { load: () => import("@/routes/extensie-chrome") },
  "/aplicatie-mobila": { load: () => import("@/routes/aplicatie-mobila") },
  "/dezvoltatori": { load: () => import("@/routes/dezvoltatori") },
  "/intrebari-frecvente": { load: () => import("@/routes/intrebari-frecvente") },
  "/dictionar-imobiliar": { load: () => import("@/routes/dictionar-imobiliar") },
  "/comparatie": { load: () => import("@/routes/comparatie.index") },
  "/comparatie/cost-crm-pe-agentie-vs-pe-agent": { load: () => import("@/routes/comparatie.cost-crm-pe-agentie-vs-pe-agent") },
  "/alternative": { load: () => import("@/routes/alternative") },
  "/agentii": { load: () => import("@/routes/agentii.index"), data: { partners: [], dynamic: [] } },
};

const norm = (value: string) => value.replace(/\s+/g, " ").trim();
const host = (node: React.ReactNode) => {
  const element = document.createElement("div");
  element.innerHTML = renderToString(node).replace(/<!--.*?-->/g, "");
  return element;
};
const count = (text: string, piece: string) => text.split(norm(piece)).length - 1;
const leadOf = (page: HTMLElement) => [...page.querySelectorAll("[data-public-lead]")].map((node) => norm(node.textContent ?? ""));

const pages = new Map<string, HTMLElement>();
for (const [path, route] of Object.entries(ROUTES)) {
  const { Route } = await route.load();
  const Component = Route.options.component as Page;
  await Component.preload?.();
  Route.useLoaderData = () => route.data ?? [];
  Route.useSearch = () => ({});
  pages.set(path, host(<Component />));
}
for (const page of FEATURE_PAGES) pages.set(`/functionalitati/${page.slug}`, host(<FeaturePageView page={page} />));
const PORTAL_PAGES = [...INTEGRATION_PAGES, ...DYNAMIC_INTEGRATION_PAGES].filter((page, index, all) => all.findIndex((other) => other.slug === page.slug) === index);
for (const page of PORTAL_PAGES) pages.set(`/integrari/${page.slug}`, host(<IntegrationPageView page={page} logoUrl={null} related={[]} />));
const textOf = (path: string) => norm(pages.get(path)?.textContent ?? "");

describe("SP5 — sub titlul mare stau cel mult două propoziții scurte", () => {
  it("regula: primele propoziții, neschimbate; a doua numai dacă împreună încap în limită", () => {
    expect(HERO_LEAD_SENTENCES).toBe(2);
    expect(HERO_LEAD_MAX).toBe(220);
    const short = "Prima propoziție scurtă. A doua, la fel de scurtă. A treia rămâne jos.";
    expect(leadParts([short, "Alt paragraf."])).toEqual({ lead: "Prima propoziție scurtă. A doua, la fel de scurtă.", rest: ["A treia rămâne jos.", "Alt paragraf."] });
    const long = `O propoziție lungă, ${"cu multe cuvinte ".repeat(8)}la final. ${"A doua este și ea destul de lungă ".repeat(4)}aici. A treia.`;
    const parts = leadParts([long]);
    expect(splitSentences(parts.lead)).toHaveLength(1);
    expect(`${parts.lead} ${parts.rest.join(" ")}`).toBe(long);
    expect(leadParts(["Una singură."])).toEqual({ lead: "Una singură.", rest: [] });
    expect(leadParts(["Portalul Imobli.ro preia ofertele. Sediul este pe str. Fictivă nr. 35. Restul."]).lead).toBe("Portalul Imobli.ro preia ofertele. Sediul este pe str. Fictivă nr. 35.");
  });

  it.each([...pages.keys()])("%s: un singur paragraf, cel mult două propoziții și 220 de caractere", (path) => {
    const leads = leadOf(pages.get(path)!);
    expect(leads).toHaveLength(1);
    const lead = leads[0]!;
    expect(lead.length).toBeGreaterThan(20);
    expect(lead.length).toBeLessThanOrEqual(HERO_LEAD_MAX);
    expect(splitSentences(lead).length).toBeLessThanOrEqual(HERO_LEAD_SENTENCES);
    // Sub titlu nu mai stă alt paragraf de text în afara notei de anunț a portalului.
    const hero = pages.get(path)!.querySelector(".sp-hero > div")!;
    expect([...hero.querySelectorAll(":scope > p")].filter((p) => !p.matches("[data-public-lead], .sp-offer, .sp-note"))).toHaveLength(0);
  });

  it("acoperă toate paginile din sitemap care au titlu mare și copertă", () => {
    expect(pages.size).toBe(Object.keys(ROUTES).length + FEATURE_PAGES.length + PORTAL_PAGES.length);
    expect(pages.size).toBeGreaterThan(60);
  });
});

/**
 * Propozițiile care stăteau sub titlu înainte de SP5 (răspunsul scurt de 40–60 de cuvinte) apar o singură dată;
 * restul introducerii rămâne pe pagină (două propoziții erau deja și într-un beneficiu ori într-un răspuns, neatinse aici).
 */
function expectIntroOnce(path: string, intro: string[]) {
  const text = textOf(path);
  const moved = new Set(splitSentences(conciseAnswer(intro)));
  expect(moved.size).toBeGreaterThan(1);
  for (const sentence of intro.flatMap(splitSentences)) {
    if (moved.has(sentence)) expect(count(text, sentence), sentence).toBe(1);
    else expect(count(text, sentence), sentence).toBeGreaterThanOrEqual(1);
  }
}

describe("SP5 — fiecare propoziție mutată există încă o singură dată în pagină", () => {
  it.each(Object.keys(MAIN_ANSWERS))("%s: răspunsul scurt este întreg pe pagină, fără repetări", (path) => {
    const text = textOf(path);
    for (const sentence of splitSentences(MAIN_ANSWERS[path]!)) {
      // Nota de sub butoanele paginii aplicației spune deja propoziția despre iPhone, iar întrebarea despre iPhone o are în răspuns.
      const expected = path === "/aplicatie-mobila" && MOBILE_APP_HERO_NOTE.includes(sentence) ? 2 : 1;
      expect(count(text, sentence), sentence).toBe(expected);
    }
  });

  it.each(FEATURE_PAGES.map((page) => [page.slug, page] as const))("funcția %s: introducerea întreagă, o singură dată", (_slug, page) => {
    expectIntroOnce(`/functionalitati/${page.slug}`, page.intro);
  });

  it.each(PORTAL_PAGES.map((page) => [page.slug, page] as const))("portalul %s: introducerea întreagă, o singură dată", (_slug, page) => {
    expectIntroOnce(`/integrari/${page.slug}`, page.intro);
  });

  it.each([
    [COMPARISON_HUB.path, COMPARISON_HUB.intro],
    [COST_CALCULATOR.path, COST_CALCULATOR.intro],
    [ALTERNATIVE_PAGE.path, ALTERNATIVE_PAGE.intro],
    ["/despre", "Habitoo CRM a pornit de la o observație simplă: agenții pierd tranzacții nu pentru că le lipsesc clienții sau proprietățile, ci pentru că informația despre ele este împrăștiată. Am construit un singur loc în care totul se leagă."],
  ])("%s: textul de început este întreg pe pagină, o singură dată", (path, intro) => {
    const text = textOf(path);
    for (const sentence of splitSentences(intro)) expect(count(text, sentence), sentence).toBe(1);
    expect(leadOf(pages.get(path)!)[0]).toBe(heroParts(path, intro).lead);
  });

  it("Prețuri: textul din model sub titlu, iar răspunsul scurt întreg, sub panoul de prețuri", () => {
    const model = readFileSync("docs/model-site.html", "utf8");
    expect(model).toContain(PRICING_HERO_MODEL);
    expect(PRICING_HERO_MODEL).toBe("Alegi planul după numărul de conturi, cu administratorul inclus. La plata anuală, Basic, Pro și Unlimited costă jumătate.");
    // Adevărat după setările actuale: reducerea de 50% există numai la Basic, Pro și Unlimited, iar limitele numără administratorul.
    expect(PRICING_HERO_MODEL_HOLDS).toBe(true);
    expect(PRICING_HERO_TEXT).toBe(PRICING_HERO_MODEL);
    expect(HERO_LEADS["/preturi"]).toBe(PRICING_HERO_TEXT);
    const page = pages.get("/preturi")!;
    expect(leadOf(page)).toEqual([PRICING_HERO_MODEL]);
    const answer = page.querySelector("[data-public-answer]")!;
    expect(norm(answer.textContent ?? "")).toContain(PRICING_MAIN_ANSWER);
    expect(answer.querySelector("h2")?.textContent).toBe("Pe scurt");
    // Răspunsul vine după panoul cu planuri, nu sub titlu.
    expect(page.querySelector(".sp-pr")!.compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(page.querySelector(".sp-hero")!.contains(answer)).toBe(false);
  });

  it("Prețuri: eticheta ofertei nu intră în înălțimea coloanei pe ecran lat", () => {
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toMatch(/@media \(min-width: 981px\) \{\s*\.sp-hero > div:first-child \{ position: relative; \}\s*\.sp-hero > div:first-child > p\.sp-offer \{ position: absolute; bottom: 100%;/);
    expect(css).toMatch(/\.sp-hero \{[^}]*align-items: center;/);
  });
});

describe("SP5 — textele pentru llms descriu paginile așa cum arată acum", () => {
  const portals = portalsLabel(publicPortalCount([]));
  const md = (slug: string) => readFileSync(`src/lib/marketing/content/${slug}.md`, "utf8");
  const filled = (text: string) => norm(text.replaceAll("{{PORTALS_LABEL}}", portals).replace(/\[([^\]]+)\]\([^)]+\)/g, "$1"));
  const DOCUMENTS: Record<string, string> = {
    functionalitati: "/functionalitati", integrari: "/integrari", preturi: "/preturi", despre: "/despre", contact: "/contact",
    "anunturi-proprietari": "/anunturi-proprietari", "analiza-comparativa-de-piata": "/analiza-comparativa-de-piata",
    "colaborare-intre-agentii": "/colaborare-intre-agentii", "comisioane-agenti-imobiliari": "/comisioane-agenti-imobiliari",
    "import-proprietati": "/import-proprietati", "extensie-chrome": "/extensie-chrome", "aplicatie-mobila": "/aplicatie-mobila",
  };

  it.each(Object.entries(DOCUMENTS))("%s.md: aceleași titluri de secțiune ca pagina, în aceeași ordine, și același text sub titlu", (slug, path) => {
    const page = pages.get(path)!;
    const shown = (level: string) => [...page.querySelectorAll(level)].filter((node) => !node.closest("figure, [role=img], [aria-hidden=true]")).map((node) => norm(node.textContent ?? ""));
    const written = (marks: string) => [...md(slug).matchAll(new RegExp(`^${marks} (.+)$`, "gm"))].map((match) => filled(match[1]!));
    expect(written("#")).toEqual(shown("h1"));
    // Fișierele sunt făcute din pagina servită, care are și portalurile adăugate din SuperAdmin; titlurile de secțiune nu depind de ele.
    expect(written("##")).toEqual(shown("h2"));
    expect(filled(md(slug))).toContain(leadOf(page)[0]);
  });

  it("nu mai descriu secțiuni scoase de pe site", () => {
    const all = Object.keys(DOCUMENTS).concat("home").map(md).join("\n");
    for (const gone of [
      "Transformă modul în care lucrezi cu clienții și proprietățile.", "Habitoo Catch: anunțuri preluate dintr-un clic", "Trei pași, cu AI alături",
      "AI-ul lucrează pentru agent, agentul decide.", "Prețuri simple, fără surprize", "Apartament 2 camere · 73.000 €", "Aprobă descrierea", "Creează agenția Solicită o demonstrație",
    ]) expect(all, gone).not.toContain(gone);
    expect(md("home")).toMatch(/^# CRM-ul imobiliar cu AI\. Tu decizi, AI-ul execută\.$/m);
    for (const title of ["Tot ce folosește agenția, într-un singur loc", "Habi pregătește, tu aprobi", "De la anunț la semnare", "Prețuri simple"]) expect(md("home")).toContain(`## ${title}\n`);
  });

  it("cifrele care se schimbă rămân de completat la citire, fără valori vechi lipite de ele", () => {
    for (const slug of ["anunturi-proprietari", "analiza-comparativa-de-piata"]) {
      const lines = md(slug).split("\n").filter((line) => line.includes("{{PUBLIC_STATISTICS}}"));
      expect(lines.length, slug).toBe(2);
      for (const line of lines) expect(line, slug).toMatch(/^\{\{PUBLIC_STATISTICS\}\}( Pentru o analiză .+)?$/);
    }
    expect(md("home")).toContain("\n{{HOME_PORTALS_ANSWER}}\n");
    for (const slug of ["home", "integrari", "functionalitati", "despre"]) {
      expect(md(slug), slug).toContain("{{PORTALS_LABEL}}");
      expect(md(slug), slug).not.toMatch(/\d+ de portaluri/);
    }
    // Portalurile adăugate din SuperAdmin ajung în llms-full din registrul dinamic, nu din fișierele fixe.
    const slugs = new Set(PORTAL_PAGES.map((page) => page.slug));
    for (const link of md("integrari").matchAll(/\]\(\/integrari\/([^)#?]+)\)/g)) expect(slugs.has(link[1]!), link[1]).toBe(true);
  });

  it("llms-full: funcțiile și portalurile au secțiunile paginii, fără paragraful scos de pe paginile de portal", () => {
    const full = buildLlmsFullTxt();
    for (const page of PORTAL_PAGES) expect(full.includes(page.whyHabitoo), page.slug).toBe(false);
    expect(full.includes("### Activare\n")).toBe(false);
    const portal = INTEGRATION_PAGES.find((page) => page.slug === "imobli")!;
    const section = full.slice(full.indexOf(`Source: https://www.habitoo.ro/integrari/${portal.slug}\n`));
    const order = ["### Cum lucrezi", "### Ce poți face", "### Cum activezi", "### Bine de știut"].map((title) => section.indexOf(title));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    for (const piece of [...portal.intro, ...portal.dailyWork, ...portal.canDo, portal.activationText, ...portal.notes]) expect(full.includes(piece), piece).toBe(true);
    const feature = FEATURE_PAGES[0]!;
    const featureSection = full.slice(full.indexOf(`Source: https://www.habitoo.ro/functionalitati/${feature.slug}\n`));
    expect(featureSection.indexOf("### Ce câștigi")).toBeLessThan(featureSection.indexOf("### Cum lucrezi"));
    const featureEnd = featureSection.indexOf("\n## ", 10);
    expect(featureSection.slice(0, featureEnd).includes("### Cum funcționează")).toBe(false);
    for (const piece of feature.intro) expect(full.includes(piece), piece).toBe(true);
  });
});
