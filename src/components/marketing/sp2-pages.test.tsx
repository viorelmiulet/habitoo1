// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (orig) => {
  const actual = await orig<typeof import("@tanstack/react-router")>();
  const Link = ({ children, to, params, search: _s, hash: _h, ...rest }: Record<string, unknown>) => {
    const href = Object.entries((params ?? {}) as Record<string, string>).reduce((path, [key, value]) => path.replace(`$${key}`, value), String(to));
    return <a href={href} {...rest}>{children as never}</a>;
  };
  return { ...actual, Link, useLocation: () => ({ pathname: "/" }) };
});
vi.mock("@/components/marketing/CrmLink", () => ({ CrmLink: ({ children, to, className }: { children: unknown; to: string; className?: string }) => <a href={to} className={className}>{children as never}</a> }));
vi.mock("@/components/marketing/PublicLayout", () => ({ PublicLayout: ({ children }: { children: unknown }) => <main>{children as never}</main> }));

import { publicPortalLogoSrc } from "@/components/app/PortalLogo";
import { HB_GLYPHS } from "@/components/icons/hb-glyphs";
import { buildSitemapXml } from "@/lib/blog-discovery";
import { FEATURE_PAGES } from "@/lib/marketing/feature-pages";
import { BENEFIT_GLYPHS, PAGE_COVERS, PAGE_STEPS, PORTAL_GROUPS } from "@/lib/marketing/page-covers";
import { splitSentences } from "@/lib/marketing/sentences";
import { DYNAMIC_INTEGRATION_PAGES, INTEGRATION_PAGES as STATIC_PAGES, integrationFeatures } from "@/lib/portals/integration-pages";
import { dailyWorkTitles, portalGroup } from "@/lib/portals/portal-group";
import { FeaturePageView } from "./FeaturePageView";
import { IntegrationPageView, portalCover } from "./IntegrationPageView";
import { MobileAppPage } from "./MobileAppPage";
import { activationSteps } from "./PortalActivationDemo";

/** Paginile de portal din sitemap: cele din registru și cele adăugate din SuperAdmin. */
const INTEGRATION_PAGES = [...STATIC_PAGES, ...DYNAMIC_INTEGRATION_PAGES];
const GROUPS = /^\/(functionalitati|integrari|preturi|anunturi-proprietari|analiza-comparativa-de-piata|colaborare-intre-agentii|comisioane-agenti-imobiliari|import-proprietati|extensie-chrome|aplicatie-mobila)(\/|$)/;
const sitemapPaths = [...buildSitemapXml([], new Date("2026-12-30T00:00:00Z")).matchAll(/<loc>https:\/\/www\.habitoo\.ro([^<]*)<\/loc>/g)].map((m) => m[1] || "/").filter((path) => GROUPS.test(path));
const render = (node: React.ReactNode) => {
  const host = document.createElement("div");
  host.innerHTML = renderToString(node);
  return host;
};
const plain = (host: HTMLElement) => (host.textContent ?? "").replace(/\s+/g, " ");
const norm = (value: string) => value.replace(/\s+/g, " ").trim();

describe("SP2 — fiecare pagină din sitemap are locul și coperta ei", () => {
  it("paginile din aceste grupuri sunt toate cunoscute: copertă proprie sau pagină de portal", () => {
    expect(sitemapPaths.length).toBeGreaterThan(50);
    for (const path of sitemapPaths) {
      const portal = path.startsWith("/integrari/") ? INTEGRATION_PAGES.find((page) => `/integrari/${page.slug}` === path) : undefined;
      expect(Boolean(PAGE_COVERS[path]) || Boolean(portal), path).toBe(true);
    }
    for (const page of FEATURE_PAGES) expect(sitemapPaths).toContain(`/functionalitati/${page.slug}`);
    for (const page of INTEGRATION_PAGES) expect(sitemapPaths).toContain(`/integrari/${page.slug}`);
  });

  it("fiecare adresă cu copertă are o pagină: fișier de rută sau funcție din registru", () => {
    for (const path of Object.keys(PAGE_COVERS)) {
      const slug = path.match(/^\/functionalitati\/(.+)$/)?.[1];
      if (slug) expect(FEATURE_PAGES.some((page) => page.slug === slug), path).toBe(true);
      else expect([`${path}.tsx`, `${path}.index.tsx`, `/${path.slice(1).replaceAll("/", ".")}.tsx`].some((file) => existsSync(`src/routes${file}`)), path).toBe(true);
    }
  });

  it("nu există două coperte la fel: alt desen și alt conținut pentru fiecare pagină", () => {
    const covers = Object.entries(PAGE_COVERS);
    expect(new Set(covers.map(([, cover]) => cover.glyph)).size).toBe(covers.length);
    expect(new Set(covers.map(([, cover]) => JSON.stringify([cover.first, cover.second]))).size).toBe(covers.length);
    expect(new Set(covers.map(([, cover]) => cover.label)).size).toBe(covers.length);
    for (const [path, cover] of covers) {
      expect(HB_GLYPHS[cover.glyph], path).toBeDefined();
      expect(cover.label, path).toMatch(/^Exemplu/);
      for (const line of [...(cover.first.rows ?? []), ...(cover.second.rows ?? [])]) expect(HB_GLYPHS[line.glyph], path).toBeDefined();
    }
  });

  it("pașii adăugați au câte patru intrări, iar desenele beneficiilor acoperă fiecare beneficiu", () => {
    for (const [path, steps] of Object.entries(PAGE_STEPS)) {
      expect(PAGE_COVERS[path], path).toBeDefined();
      expect(steps, path).toHaveLength(4);
    }
    for (const page of FEATURE_PAGES) {
      expect(BENEFIT_GLYPHS[page.slug]?.length, page.slug).toBe(page.benefits.length);
      for (const glyph of BENEFIT_GLYPHS[page.slug] ?? []) expect(HB_GLYPHS[glyph], page.slug).toBeDefined();
    }
  });
});

describe("SP2 — paginile de funcții (vederea fn)", () => {
  it.each(FEATURE_PAGES.map((page) => [page.slug, page] as const))("%s: un H1, coperta ei, „Ce câștigi”, „Cum lucrezi”, textul întreg și întrebările", (_slug, page) => {
    const host = render(<FeaturePageView page={page} />);
    const text = plain(host);
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    expect(host.querySelector("h1")?.textContent).toBe(page.h1);
    const covers = host.querySelectorAll(".sp-cv");
    expect(covers).toHaveLength(1);
    expect(covers[0]?.getAttribute("role")).toBe("img");
    expect(covers[0]?.getAttribute("aria-label")).toBe(PAGE_COVERS[`/functionalitati/${page.slug}`]?.label);
    expect(covers[0]?.textContent).toContain("Exemplu");
    expect([...host.querySelectorAll("h2")].map((h) => h.textContent).slice(0, 2)).toEqual(["Ce câștigi", "Cum lucrezi"]);
    expect(host.querySelectorAll(".sp-bn > li")).toHaveLength(page.benefits.length);
    expect(host.querySelectorAll(".sp-st > li")).toHaveLength(page.steps.length);
    for (const item of [...page.benefits, ...page.steps]) expect(text, item.title).toContain(item.title);
    for (const sentence of page.intro.flatMap(splitSentences)) expect(text, sentence).toContain(norm(sentence));
    expect(host.querySelectorAll("details")).toHaveLength(page.faq.length);
    for (const item of page.faq) {
      expect(text).toContain(item.q);
      expect(text).toContain(item.a);
    }
    expect(host.querySelector("nav[aria-label='Navigare']")?.textContent).toBe(`Acasă/Funcționalități/${page.name}`);
    // Pe telefon coperta vine după titlu și butoane: în pagină stă după coloana cu text.
    const hero = host.querySelector(".sp-hero")!;
    expect(hero.children[0]?.querySelector("h1, .sp-act")).not.toBeNull();
    expect(hero.children[1]?.classList.contains("sp-cv")).toBe(true);
    expect(host.querySelector("img[data-public-page-photo]")).toBeNull();
  });
});

describe("SP2 — paginile de portal (vederea int)", () => {
  it("fiecare pagină de portal din sitemap este în grupul ei, cu culoarea grupului", () => {
    expect(INTEGRATION_PAGES).toHaveLength(sitemapPaths.filter((path) => path.startsWith("/integrari/")).length);
    for (const page of INTEGRATION_PAGES) {
      const group = portalGroup(page);
      expect(group).toBe(page.portalId === "facebook_catalog" ? "ads" : integrationFeatures(page).direct ? "direct" : "feed");
      expect(portalCover(page).glyph).toBe(PORTAL_GROUPS[group].glyph);
      expect(dailyWorkTitles(page)).toHaveLength(page.dailyWork.length);
    }
    expect(new Set(Object.values(PORTAL_GROUPS).map((group) => group.glyph)).size).toBe(3);
    for (const page of INTEGRATION_PAGES) expect(portalCover(page).first.title).toBe(page.name);
    expect(new Set(STATIC_PAGES.map((page) => JSON.stringify(portalCover(page).first))).size).toBe(STATIC_PAGES.length);
  });

  it.each(INTEGRATION_PAGES.map((page) => [page.slug, page] as const))("%s: un H1, coperta cu numele și logoul lui, nicio informație proprie pierdută", (_slug, page) => {
    const host = render(<IntegrationPageView page={page} logoUrl={null} related={page.related.slice(0, 3)} />);
    const text = plain(host);
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    expect(host.querySelector("h1")?.textContent).toBe(`Integrare Habitoo CRM cu ${page.name}`);
    expect(host.querySelectorAll(".sp-cv")).toHaveLength(1);
    const card = host.querySelector(".sp-cv .sp-f1")!;
    expect(card.textContent).toContain(page.name);
    expect(card.textContent).toContain(PORTAL_GROUPS[portalGroup(page)].title);
    const logo = publicPortalLogoSrc(page.portalId);
    if (logo) expect([...card.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toContain(logo);

    const own = [
      ...page.intro.flatMap(splitSentences),
      ...page.canDo,
      ...page.dailyWork,
      ...activationSteps(page.activationText),
      ...page.notes,
      ...page.faq.flatMap((item) => [item.q, item.a]),
      ...(page.announcement ? [page.announcement] : []),
      ...(page.website ? [page.website.label] : []),
    ];
    for (const piece of own) expect(text, piece).toContain(norm(piece));
    if (page.website) expect(host.querySelector(`a[href="${page.website.href}"]`)).not.toBeNull();
    expect(host.querySelectorAll("details")).toHaveLength(page.faq.length);
    // Paragraful identic de pe toate paginile nu mai apare.
    expect(text).not.toContain(norm(page.whyHabitoo));
    expect(text).not.toContain("cel mai mult timp se pierde cu aceleași date scrise de mai multe ori");
  });

  it("un portal adăugat din SuperAdmin își arată logoul propriu pe copertă", () => {
    const page = INTEGRATION_PAGES[0]!;
    const host = render(<IntegrationPageView page={page} logoUrl="/api/public/portal-logo/exemplu" related={[]} />);
    expect(host.querySelector(".sp-cv .sp-f1 img")?.getAttribute("src")).toBe("/api/public/portal-logo/exemplu");
  });
});

describe("SP2 — paginile cu adresă proprie, prețurile și paginile principale", () => {
  it("aplicația mobilă are un H1, coperta ei și titlurile fixe", () => {
    const host = render(<MobileAppPage />);
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    expect(host.querySelectorAll(".sp-cv")).toHaveLength(1);
    expect([...host.querySelectorAll("h2")].map((h) => h.textContent).slice(0, 3)).toEqual(["Ce faci din aplicație", "Trei pași", "Cum arată aplicația"]);
  });

  it.each([
    ["anunturi-proprietari", "/anunturi-proprietari"], ["analiza-comparativa-de-piata", "/analiza-comparativa-de-piata"], ["colaborare-intre-agentii", "/colaborare-intre-agentii"],
    ["comisioane-agenti-imobiliari", "/comisioane-agenti-imobiliari"], ["import-proprietati", "/import-proprietati"],
  ])("%s folosește pagina comună de funcție, cu limitele și întrebările ei, fără fotografia veche", (file, path) => {
    const source = readFileSync(`src/routes/${file}.tsx`, "utf8");
    expect(source).toContain("<ModulePageView");
    expect(source).toContain("limitsTitle=\"Ce nu face");
    expect(source).toMatch(/faq=\{/);
    expect(source).not.toContain("PublicPhotoHeading");
    expect(source).not.toContain("preloadImage");
    expect(PAGE_COVERS[path]).toBeDefined();
    expect(PAGE_STEPS[path]).toHaveLength(4);
  });

  it("Funcționalități, Integrări, Prețuri și Extensia Chrome au coperta lor, fără fotografia de birou la început", () => {
    for (const [file, path] of [["functionalitati", "/functionalitati"], ["integrari", "/integrari"], ["preturi", "/preturi"], ["extensie-chrome", "/extensie-chrome"]] as const) {
      const source = readFileSync(`src/routes/${file}.tsx`, "utf8");
      expect(source, file).toContain("<PageHero");
      expect(source, file).toContain(path === "/extensie-chrome" ? "PAGE_COVERS[CHROME_EXTENSION_PATH]" : `PAGE_COVERS["${path}"]`);
      expect(source, file).not.toContain("PublicPhotoHeading");
      expect(source, file).not.toContain("publicPhotoHead(");
    }
    const pricing = readFileSync("src/routes/preturi.tsx", "utf8");
    expect(pricing).toContain("/comparatie/cost-crm-pe-agentie-vs-pe-agent");
    // PR1: cardul de plan este comun cu prima pagină.
    const planCards = readFileSync("src/components/marketing/PlanCards.tsx", "utf8");
    expect(planCards).toContain("Recomandat");
    expect(planCards).toContain("p.highlights");
    const integrations = readFileSync("src/routes/integrari.tsx", "utf8");
    expect(integrations).toContain("matchesPortalSearch(item.name, query)");
    expect(integrations).toContain("Ce face fiecare integrare");
  });
});
