import { existsSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (orig) => {
  const actual = await orig<typeof import("@tanstack/react-router")>();
  const Link = ({ children, to, params, search: _s, ...rest }: Record<string, unknown>) => {
    const slug = (params as { slug?: string } | undefined)?.slug;
    return <a href={slug ? String(to).replace("$slug", slug) : String(to)} {...rest}>{children as never}</a>;
  };
  return { ...actual, Link, useLocation: () => ({ pathname: "/dictionar-imobiliar" }) };
});
vi.mock("@/components/marketing/PublicLayout", () => ({ PublicLayout: ({ children }: { children: unknown }) => <main>{children as never}</main> }));

import { buildLlmsTxt, buildSitemapXml } from "@/lib/blog-discovery";
import { footerColumns } from "@/components/marketing/public-nav";
import { PUBLIC_COVER_PATHS } from "@/components/marketing/public-head";
import { needsAppFont } from "@/lib/app-font";
import { BLOG_ARTICLES_2026_11 } from "@/lib/marketing/blog-articles-2026-11";
import { BLOG_ARTICLES_2026_12 } from "@/lib/marketing/blog-articles-2026-12";
import { BLOG_SUMMARY_POINTS } from "@/lib/marketing/blog-summary-points";
import { contentModified } from "@/lib/marketing/content-revisions";
import { featurePageBySlug } from "@/lib/marketing/feature-pages";
import { GLOSSARY, GLOSSARY_DESCRIPTION, GLOSSARY_INTRO, GLOSSARY_META_TITLE, GLOSSARY_NOTE, glossaryAnchor, matchesGlossarySearch } from "@/lib/marketing/glossary";
import { buildLlmsFullTxt } from "@/lib/marketing/llms-full";
import { isMarketingPath } from "@/lib/marketing/public-http";
import { Route } from "@/routes/dictionar-imobiliar";

const SITE = "https://www.habitoo.ro";
const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#x27;");
const Page = Route.options.component as unknown as (() => React.JSX.Element) & { preload?: () => Promise<unknown> };
await Page.preload?.();
const html = renderToString(<Page />);
type Head = { meta: Record<string, string>[]; scripts: { children: string }[] };
const head = (Route.options.head as unknown as (context: unknown) => Head)({ params: {}, matches: [] });
const graph = (JSON.parse(head.scripts[0]?.children ?? "{}") as { "@graph": Record<string, unknown>[] })["@graph"];

describe("/dictionar-imobiliar (SSR)", () => {
  it("are 26 de termeni, fiecare cu h2 ancorat și definiția lui, în ordinea din listă", () => {
    expect(GLOSSARY).toHaveLength(26);
    const headings = [...html.matchAll(/<h2 id="([^"]+)"[^>]*>([^<]*)<\/h2>/g)].map((match) => [match[1], match[2]]);
    expect(headings).toEqual(GLOSSARY.map((item) => [glossaryAnchor(item.term), escape(item.term)]));
    for (const item of GLOSSARY) {
      const after = html.slice(html.indexOf(`<h2 id="${glossaryAnchor(item.term)}"`));
      expect(after.slice(0, after.indexOf("</p>")), item.term).toContain(`>${escape(item.definition)}`);
    }
    expect(html).toMatch(/<h1[^>]*>Dicționar imobiliar<\/h1>/);
    expect(html).toContain(escape(GLOSSARY_INTRO));
    expect(html).toContain(escape(GLOSSARY_NOTE));
    expect(html).not.toContain("link:");
  });

  it("termenii sunt în ordine alfabetică românească, iar ancorele sunt unice și fără diacritice", () => {
    const terms = GLOSSARY.map((item) => item.term);
    expect([...terms].sort(new Intl.Collator("ro").compare)).toEqual(terms);
    const anchors = terms.map(glossaryAnchor);
    expect(new Set(anchors).size).toBe(anchors.length);
    for (const anchor of anchors) expect(anchor).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(anchors.slice(0, 4)).toEqual(["agent-imobiliar", "analiza-comparativa-de-piata-acp", "ansamblu-rezidential", "antecontract-precontract"]);
  });

  it("are căutarea din model și coperta, iar un link vechi spre un termen găsește ancora lui", () => {
    expect(html).toMatch(/<input[^>]*class="sp-q"[^>]*placeholder="Caută un termen"[^>]*aria-label="Caută un termen"/);
    expect(html.match(/class="sp-cv"/g)).toHaveLength(1);
    // Ancorele folosite până acum în linkuri, neschimbate.
    for (const anchor of ["antecontract-precontract", "carte-funciara", "comision-imobiliar", "releveu", "suprafata-utila"]) expect(html, anchor).toContain(`<h2 id="${anchor}"`);
    expect(html).not.toMatch(/<article[^>]*hidden/);
  });

  it("căutarea potrivește cu și fără diacritice, în nume și în definiție", () => {
    const found = (query: string) => GLOSSARY.filter((item) => matchesGlossarySearch(item, query)).map((item) => item.term);
    expect(found("")).toHaveLength(GLOSSARY.length);
    expect(found("suprafata")).toEqual(found("Suprafață"));
    expect(found("suprafata")).toEqual(expect.arrayContaining(["Suprafață construită", "Suprafață utilă"]));
    expect(found("ARVUNA")).toContain("Arvună");
    expect(found("carte funciara")).toContain("Carte funciară");
    expect(found("zzzz")).toEqual([]);
  });

  it("JSON-LD are DefinedTermSet cu aceleași texte, WebPage și breadcrumb", () => {
    const set = graph.find((node) => node["@type"] === "DefinedTermSet");
    expect(set).toMatchObject({ "@id": `${SITE}/dictionar-imobiliar#dictionar`, inLanguage: "ro" });
    expect((set?.["hasDefinedTerm"] as Record<string, unknown>[]).map((term) => [term["@type"], term["name"], term["description"], term["url"]])).toEqual(
      GLOSSARY.map((item) => ["DefinedTerm", item.term, item.definition, `${SITE}/dictionar-imobiliar#${glossaryAnchor(item.term)}`]),
    );
    expect(graph.find((node) => node["@id"] === `${SITE}/dictionar-imobiliar#webpage`)).toMatchObject({ description: GLOSSARY_DESCRIPTION, dateModified: "2026-12-26" });
    expect(graph.some((node) => node["@type"] === "BreadcrumbList")).toBe(true);
  });

  it("are titlul, descrierea și coperta cerute", () => {
    expect(head.meta.find((meta) => meta["title"])?.["title"]).toBe("Dicționar imobiliar: termeni explicați | Habitoo CRM");
    expect(GLOSSARY_META_TITLE.length).toBeLessThanOrEqual(62);
    expect(head.meta.find((meta) => meta["name"] === "description")?.["content"]).toBe("Termenii folosiți într-o agenție imobiliară, explicați pe scurt: ACP, antecontract, carte funciară, comision, exclusivitate, lead, MLS, releveu și alții.");
    expect(GLOSSARY_DESCRIPTION.length).toBeLessThanOrEqual(160);
    expect(head.meta.find((meta) => meta["property"] === "og:image")?.["content"]).toContain("/assets/page-og/dictionar-imobiliar.jpg");
    expect(PUBLIC_COVER_PATHS.has("/dictionar-imobiliar")).toBe(true);
  });
});

describe("linkurile interne din dicționar", () => {
  const links = GLOSSARY.flatMap((item) => (item.link ? [{ term: item.term, ...item.link }] : []));
  const blogSlugs = new Set([...BLOG_ARTICLES_2026_11, ...BLOG_ARTICLES_2026_12].map((article) => article.slug).concat(Object.keys(BLOG_SUMMARY_POINTS)));

  it("17 termeni au link, afișat sub definiție cu numele paginii", () => {
    expect(links).toHaveLength(17);
    for (const link of links) {
      const after = html.slice(html.indexOf(`<h2 id="${glossaryAnchor(link.term)}"`));
      expect(after.slice(0, after.indexOf("</article>")), link.term).toContain(`href="${link.to}"`);
    }
  });

  it.each(links)("$term → $to duce la o pagină existentă", ({ to, label }) => {
    if (to.startsWith("/functionalitati/")) expect(featurePageBySlug(to.slice("/functionalitati/".length))?.name).toBe(label);
    else if (to.startsWith("/blog/")) expect(blogSlugs.has(to.slice("/blog/".length))).toBe(true);
    else expect(existsSync(`src/routes${to}.tsx`)).toBe(true);
  });
});

describe("pagina în listele comune", () => {
  it("apare în sitemap-pages, llms.txt, llms-full.txt și subsol", () => {
    expect(buildSitemapXml([], new Date("2026-12-26T00:00:00Z"))).toContain(`<loc>${SITE}/dictionar-imobiliar</loc>\n    <lastmod>2026-12-26</lastmod>`);
    expect(buildLlmsTxt([], new Date("2026-12-26T00:00:00Z"), false, null)).toContain(`- [Dicționar imobiliar](${SITE}/dictionar-imobiliar): `);
    const full = buildLlmsFullTxt();
    expect(full).toContain(`## Dicționar imobiliar\n\nSource: ${SITE}/dictionar-imobiliar\n\nActualizat: 2026-12-26\n`);
    for (const item of GLOSSARY) expect(full).toContain(`### ${item.term}\n\n${item.definition}`);
    const product = footerColumns[0].links.find((link) => link.to === "/dictionar-imobiliar");
    expect(footerColumns[0].title).toBe("Produs");
    expect(product?.label).toBe("Dicționar imobiliar");
  });

  it("este pagină de prezentare, cu dată editorială și fără foaia de fonturi a aplicației", () => {
    expect(isMarketingPath("/dictionar-imobiliar")).toBe(true);
    expect(contentModified("/dictionar-imobiliar")).toBe("2026-12-26");
    expect(needsAppFont("/dictionar-imobiliar")).toBe(false);
  });
});
