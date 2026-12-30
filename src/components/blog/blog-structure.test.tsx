// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Suspense, act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { prerenderToNodeStream } from "react-dom/static";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@tanstack/react-router", async (orig) => {
  const actual = await orig<typeof import("@tanstack/react-router")>();
  const Link = ({ children, to, params, search: _s, activeProps: _a, ...rest }: Record<string, unknown>) => (
    <a href={String(to).replace("$slug", String((params as { slug?: string } | undefined)?.slug ?? ""))} {...rest}>{children as never}</a>
  );
  return { ...actual, Link, useLocation: () => ({ pathname: "/blog/articol" }) };
});
vi.mock("@/components/marketing/PublicLayout", () => ({ PublicLayout: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

import { ArticleToc, hasOwnNumber } from "./ArticleReading";
import { ArticleShare, shareArticle } from "./ArticleShare";
import { summaryPointsFromText } from "@/components/superadmin/BlogEditor";
import type { BlogPost } from "@/lib/blog";
import { blogBreadcrumbJsonLd, tocHeading, withHeadingAnchors, withoutClosingSummary } from "@/lib/marketing/blog-aeo";
import { BLOG_ARTICLES_2026_11 } from "@/lib/marketing/blog-articles-2026-11";
import { BLOG_SUMMARY_POINTS } from "@/lib/marketing/blog-summary-points";
import { buildLlmsFullTxt } from "@/lib/marketing/llms-full";
import { Route as Article } from "@/routes/blog.$slug";

const POINTS = ["Primul punct fictiv.", "Al doilea punct fictiv.", "Al treilea punct fictiv.", "Al patrulea punct fictiv."];
const BODY = "<h2>Prima secțiune</h2><p>Text fictiv unu.</p><h2>A doua secțiune</h2><p>Text fictiv doi.</p><h2>A treia secțiune</h2><p>Text fictiv trei.</p>";
const CLOSING = "<h2>Pe scurt</h2><p>Rezumat de final fictiv.</p>";
const NOTE = "<hr><blockquote><p><strong>Notă:</strong> text informativ fictiv.</p></blockquote>";

const post = (over: Partial<BlogPost> = {}): BlogPost => ({
  id: "p1", slug: "articol-fictiv", title: "Articol fictiv despre organizare", excerpt: "Rezumat fictiv al articolului.", content: "",
  contentHtml: BODY + CLOSING + NOTE, cover_image_url: "/assets/coperta.jpg", category: "Organizare", author_name: "Habitoo CRM", status: "published",
  published_at: "2026-11-02T08:00:00Z", reading_minutes: 4, seo_title: null, seo_description: null, faq: [{ q: "Întrebare fictivă?", a: "Răspuns fictiv." }],
  summary_points: POINTS, created_at: "2026-11-01T08:00:00Z", updated_at: "2026-11-02T08:00:00Z", ...over,
});

const Page = Article.options.component as () => ReactNode;
async function render(value: BlogPost) {
  vi.spyOn(Article, "useLoaderData").mockReturnValue({ post: value, similar: [post({ id: "p2", slug: "al-doilea", title: "Al doilea articol fictiv" })] } as never);
  const { prelude } = await prerenderToNodeStream(<Suspense fallback={null}><Page /></Suspense>);
  let html = "";
  for await (const chunk of prelude) html += String(chunk);
  const doc = new DOMParser().parseFromString(html.replace(/<!-- -->/g, ""), "text/html");
  return { html, doc };
}
const texts = (doc: Document, selector: string) => [...doc.querySelectorAll(selector)].map((el) => el.textContent?.trim() ?? "");

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); document.body.innerHTML = ""; });

describe("caseta „Pe scurt”", () => {
  it("cu puncte: 3–5 elemente de listă, înaintea cuprinsului", async () => {
    const { doc } = await render(post());
    const box = doc.querySelector('section[aria-label="Pe scurt"]')!;
    expect(texts(doc, 'section[aria-label="Pe scurt"] li')).toEqual(POINTS);
    expect(box.querySelectorAll("li").length).toBeGreaterThanOrEqual(3);
    expect(box.querySelectorAll("li").length).toBeLessThanOrEqual(5);
    expect(box.textContent).not.toContain("Rezumat fictiv al articolului.");
    const toc = doc.querySelector('nav[aria-label="Cuprins"]')!;
    expect(box.compareDocumentPosition(toc) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("fără puncte: propoziția din rezumat, fără listă", async () => {
    const { doc } = await render(post({ summary_points: [] }));
    const box = doc.querySelector('section[aria-label="Pe scurt"]')!;
    expect(box.querySelectorAll("li")).toHaveLength(0);
    expect(box.querySelector("p:last-child")?.textContent).toBe("Rezumat fictiv al articolului.");
  });

  it("toate cele 12 articole publicate au 3–5 puncte, fără prețuri", () => {
    const all = Object.values(BLOG_SUMMARY_POINTS);
    expect(all).toHaveLength(12);
    for (const points of all) {
      expect(points.length).toBeGreaterThanOrEqual(3);
      expect(points.length).toBeLessThanOrEqual(5);
      for (const point of points) expect(point).not.toMatch(/€|\beuro\b|\blei\b|\bRON\b|\d/i);
    }
  });
});

describe("secțiunea „Pe scurt” de la final", () => {
  it("nu apare în corp și nici în cuprins; nota de după ea rămâne", async () => {
    const { doc } = await render(post());
    expect(texts(doc, ".blog-prose h2")).toEqual(["Prima secțiune", "A doua secțiune", "A treia secțiune"]);
    expect(doc.querySelector(".blog-prose")?.textContent).not.toContain("Rezumat de final fictiv.");
    expect(doc.querySelector(".blog-prose")?.textContent).toContain("text informativ fictiv.");
    expect(texts(doc, 'nav[aria-label="Cuprins"] a')).toEqual(["Prima secțiune", "A doua secțiune", "A treia secțiune"]);
  });

  it("se scoate doar ultima secțiune numită așa", () => {
    expect(withoutClosingSummary(BODY + CLOSING)).toBe(BODY);
    expect(withoutClosingSummary(BODY + CLOSING + NOTE)).toBe(`${BODY}\n${NOTE}`);
    expect(withoutClosingSummary(BODY)).toBe(BODY);
    const middle = `<h2>Pe scurt</h2><p>La început.</p>${BODY}`;
    expect(withoutClosingSummary(middle)).toBe(middle);
  });
});

describe("cuprinsul", () => {
  it("titlul are numărul de intrări, iar lista rămâne numerotată cu ancore", async () => {
    const { doc } = await render(post());
    const nav = doc.querySelector('nav[aria-label="Cuprins"]')!;
    expect(nav.querySelector("p")?.textContent).toBe("Cuprins – 3 secțiuni");
    expect(nav.querySelectorAll("ol > li > a")).toHaveLength(3);
    expect([...nav.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["#prima-sectiune", "#a-doua-sectiune", "#a-treia-sectiune"]);
    for (const a of nav.querySelectorAll("a")) expect(doc.getElementById(a.getAttribute("href")!.slice(1))?.tagName).toBe("H2");
  });

  it("numără intrările și acordă numeralul; titlurile din articol nu primesc numere", () => {
    expect(tocHeading(5)).toBe("Cuprins – 5 secțiuni");
    expect(tocHeading(19)).toBe("Cuprins – 19 secțiuni");
    expect(tocHeading(21)).toBe("Cuprins – 21 de secțiuni");
    expect(withHeadingAnchors(BODY).html).toContain('<h2 id="prima-sectiune">Prima secțiune</h2>');
  });
});

describe("cuprinsul fără numerotare dublă", () => {
  const TOC = [{ id: "de-ce", text: "De ce contează" }, { id: "1-partile-contractului", text: "1. Părțile contractului" }, { id: "12-anexe", text: "12. Anexe" }, { id: "an", text: "2026 pe scurt" }, { id: "final", text: "Cum păstrezi contractele" }];
  const items = () => [...new DOMParser().parseFromString(renderToStaticMarkup(<ArticleToc toc={TOC} />), "text/html").querySelectorAll("ol > li")];

  it("intrarea care începe cu număr și punct nu primește numărul listei, iar textul rămâne întreg", () => {
    const [, first, second] = items();
    expect(first?.className).toBe("list-none");
    expect(first?.textContent).toBe("1. Părțile contractului");
    expect(first?.querySelector("a")?.getAttribute("href")).toBe("#1-partile-contractului");
    expect(second?.className).toBe("list-none");
    expect(second?.textContent).toBe("12. Anexe");
  });

  it("intrările fără număr rămân numerotate automat de listă", () => {
    const all = items();
    expect(all[0]?.parentElement?.tagName).toBe("OL");
    expect(readFileSync("src/styles.css", "utf8")).toContain(".sp-art .article-toc ol { margin: 10px 0 0; padding-left: 22px; list-style: decimal;");
    for (const index of [0, 3, 4]) expect(all[index]?.hasAttribute("class")).toBe(false);
    expect(hasOwnNumber("2026 pe scurt")).toBe(false);
    expect(hasOwnNumber("1.Fără spațiu")).toBe(false);
  });

  it("titlul numără toate intrările", () => {
    expect(renderToStaticMarkup(<ArticleToc toc={TOC} />)).toContain(">Cuprins – 5 secțiuni</p>");
    expect(items()).toHaveLength(5);
  });
});

describe("ordinea și breadcrumb-ul", () => {
  it("breadcrumb-ul vizibil are aceleași elemente ca JSON-LD", async () => {
    const value = post();
    const { doc } = await render(value);
    const visible = texts(doc, 'nav[aria-label="Fir de navigare"] li').map((text) => text.replace(/\/$/, "").trim());
    expect(visible).toEqual(["Acasă", "Blog", "Organizare", "Articol fictiv despre organizare"]);
    expect(visible).toEqual(blogBreadcrumbJsonLd(value).itemListElement.map((item) => item.name));
    expect([...doc.querySelectorAll('nav[aria-label="Fir de navigare"] a')].map((a) => a.getAttribute("href"))).toEqual(["/", "/blog", "/blog"]);
    expect(doc.querySelector('nav[aria-label="Fir de navigare"] li[aria-current="page"]')?.textContent).toBe(value.title);
    const scripts = Article.options.head!({ loaderData: { post: value, similar: [] } } as never) as { scripts: { children: string }[] };
    const graph = JSON.parse(scripts.scripts[0]!.children)["@graph"] as { "@type": string; itemListElement?: { name: string }[] }[];
    expect(graph.find((node) => node["@type"] === "BreadcrumbList")?.itemListElement?.map((item) => item.name)).toEqual(visible);
  });

  it("breadcrumb → titlu → autor și Distribuie → copertă → Pe scurt → Cuprins → corp → notă → întrebări → îndemn → înrudite", async () => {
    const { html } = await render(post());
    const marks = ['aria-label="Fir de navigare"', "<h1", "de Echipa Habitoo", "Distribuie", 'class="sp-cv', 'aria-label="Pe scurt"', 'aria-label="Cuprins"', 'class="blog-prose', "text informativ fictiv.", "Întrebări frecvente", "Gata să-ți organizezi agenția?", "Articole înrudite"];
    const at = marks.map((mark) => html.indexOf(mark));
    expect(at.every((index) => index >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});

describe("Distribuie", () => {
  const URL = "https://www.habitoo.ro/blog/articol-fictiv";

  it("folosește partajarea nativă când există și nu copiază nimic", async () => {
    const share = vi.fn().mockResolvedValue(undefined); const writeText = vi.fn();
    expect(await shareArticle(URL, "Titlu fictiv", { share, clipboard: { writeText } } as never)).toBe(false);
    expect(share).toHaveBeenCalledWith({ title: "Titlu fictiv", url: URL });
    expect(writeText).not.toHaveBeenCalled();
  });

  it("partajarea închisă de utilizator nu copiază linkul", async () => {
    const share = vi.fn().mockRejectedValue(Object.assign(new Error("anulat"), { name: "AbortError" })); const writeText = vi.fn();
    expect(await shareArticle(URL, "Titlu fictiv", { share, clipboard: { writeText } } as never)).toBe(false);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("fără partajare nativă copiază linkul și afișează „Link copiat”", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const host = document.createElement("div"); document.body.appendChild(host);
    const root = createRoot(host);
    act(() => root.render(<ArticleShare url={URL} title="Titlu fictiv" />));
    const button = host.querySelector("button")!;
    expect(button.textContent?.trim()).toBe("Distribuie");
    await act(async () => { button.click(); await Promise.resolve(); await Promise.resolve(); });
    expect(writeText).toHaveBeenCalledWith(URL);
    expect(button.textContent?.trim()).toBe("Link copiat");
    act(() => root.unmount());
    vi.unstubAllGlobals();
  });
});

describe("editorul și textul pentru asistenți", () => {
  it("editorul păstrează câte un punct pe rând, cel mult cinci", () => {
    expect(summaryPointsFromText("- Unu fictiv\n\n  Doi fictiv  \n• Trei fictiv\nPatru\nCinci\nȘase")).toEqual(["Unu fictiv", "Doi fictiv", "Trei fictiv", "Patru", "Cinci"]);
  });

  it("llms-full listează punctele noi ale fiecărui articol", () => {
    const text = buildLlmsFullTxt();
    for (const article of BLOG_ARTICLES_2026_11) {
      const section = text.slice(text.indexOf(`## ${article.title}`));
      for (const point of BLOG_SUMMARY_POINTS[article.slug] ?? []) expect(section).toContain(`- ${point}`);
      expect((BLOG_SUMMARY_POINTS[article.slug] ?? []).length).toBeGreaterThanOrEqual(3);
    }
  });
});
