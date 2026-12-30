// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

import { ArticleToc, ReadingBar, TOC_OFFSET_PX, currentHeading, readingProgress } from "./ArticleReading";
import { BlogCard } from "./BlogCard";
import type { BlogPost } from "@/lib/blog";
import { Route as Article } from "@/routes/blog.$slug";

const css = readFileSync("src/styles.css", "utf8");
const publicCss = css.slice(css.indexOf("/* motion-public:start"), css.indexOf("/* motion-public:end */"));
const reducedCss = publicCss.slice(publicCss.lastIndexOf("@media (prefers-reduced-motion: reduce)"));
const rule = (selector: string) => publicCss.split("\n").find((line) => line.startsWith(`${selector} {`)) ?? "";

const post = (over: Partial<BlogPost> = {}): BlogPost => ({
  id: "p1", slug: "articol-fictiv", title: "Articol fictiv despre organizare", excerpt: "Rezumat fictiv al articolului.", content: "",
  contentHtml: "<h2>Prima secțiune</h2><p>Text fictiv unu.</p><h2>A doua secțiune</h2><p>Text fictiv doi.</p><h2>A treia secțiune</h2><p>Text fictiv trei.</p>",
  cover_image_url: "/assets/coperta.jpg", category: "Organizare", author_name: "Habitoo CRM", status: "published",
  published_at: "2026-11-02T08:00:00Z", reading_minutes: 4, seo_title: null, seo_description: null, faq: [],
  created_at: "2026-11-01T08:00:00Z", updated_at: "2026-11-02T08:00:00Z", ...over,
});
const SIMILAR = [post({ id: "p2", slug: "al-doilea", title: "Al doilea articol fictiv" }), post({ id: "p3", slug: "al-treilea", title: "Al treilea articol fictiv" })];

let reduced = false;
let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLElement;
let frames: FrameRequestCallback[] = [];
const flush = () => act(() => { const run = frames; frames = []; for (const cb of run) cb(0); });
const scroll = () => { act(() => { window.dispatchEvent(new Event("scroll")); }); flush(); };

beforeEach(() => {
  reduced = false;
  frames = [];
  window.matchMedia = ((query: string) => ({ matches: reduced && query.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => {});
  Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("lista de articole", () => {
  it("cardul este un singur link, cu coperta desenată în cod, titlul și timpul de citire", () => {
    const html = renderToStaticMarkup(<BlogCard post={post()} />);
    expect(html).toMatch(/^<article class="sp-thumb"><a href="\/blog\/articol-fictiv" class="sp-thumb__link"><div class="sp-cv"/);
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).not.toContain("<img");
    expect(html).toContain("Articol fictiv despre organizare");
    expect(html).toContain("4 min de citit");
    // Doar articolul mare arată și rezumatul.
    expect(html).not.toContain("Rezumat fictiv al articolului.");
    expect(renderToStaticMarkup(<BlogCard post={post()} big />)).toContain("Rezumat fictiv al articolului.");
  });

  it("la trecerea peste card se schimbă doar culoarea titlului; cardurile copertei se opresc la mișcare redusă", () => {
    expect(css).toContain(".sp-thumb__link:hover h2 { color: var(--sp-gt); }");
    expect(css).not.toContain(".cover-zoom");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\n  \.sp-fr, \.sp-gb, \.sp-fg a \{ animation: none !important;/);
    expect(reducedCss).toContain(".toc-link::before { transition: none; }");
  });
});

describe("articol — HTML de server", () => {
  const Page = Article.options.component as () => ReactNode;
  const render = async () => {
    vi.spyOn(Article, "useLoaderData").mockReturnValue({ post: post(), similar: SIMILAR } as never);
    const { prelude } = await prerenderToNodeStream(<Suspense fallback={null}><Page /></Suspense>);
    let html = "";
    for await (const chunk of prelude) html += String(chunk);
    return html.replace(/<!-- -->/g, "");
  };

  it("conține tot articolul, cuprinsul și articolele înrudite, vizibile", async () => {
    const html = await render();
    for (const part of ["Articol fictiv despre organizare", "Text fictiv unu.", "Text fictiv doi.", "Text fictiv trei.", "Pe scurt", "Rezumat fictiv al articolului.", "Articole înrudite", "Al doilea articol fictiv", "Al treilea articol fictiv"]) expect(html).toContain(part);
    expect(html).toContain('<h2 id="prima-sectiune">Prima secțiune</h2>');
    expect(html).toMatch(/<nav aria-label="Cuprins"[^>]*><p[^>]*>Cuprins – 3 secțiuni<\/p><ol[^>]*><li><a class="toc-link" href="#prima-sectiune">Prima secțiune<\/a><\/li>/);
    expect(html).not.toContain('aria-current="location"'); // breadcrumb-ul își marchează pagina curentă; cuprinsul nu marchează nimic pe server
    expect(html).not.toContain("anim-wait");
  });

  it("bara de citire e decorativă și pornește goală", async () => {
    expect(await render()).toContain('<article class="sp-art sp-art--toc"><span aria-hidden="true" class="read-bar"><span class="read-bar__fill"></span></span><header');
  });

  it.each([1280, 1279, 390])("cuprinsul este lateral sticky doar de la 1280px (%ipx)", async (width) => {
    const html = await render();
    const result = execFileSync("python3", ["-c", `
import asyncio, json, sys
from playwright.async_api import async_playwright
data = json.load(sys.stdin)
async def check():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        page = await browser.new_page(viewport={"width": data["width"], "height": 900})
        await page.set_content('<style>' + data["css"] + '</style>' + data["html"], wait_until="domcontentloaded")
        print(json.dumps(await page.locator('nav[aria-label="Cuprins"]').evaluate('''nav => {
            const main = document.querySelector('.blog-reading-main');
            const intro = document.querySelector('.blog-reading-intro');
            const prose = document.querySelector('.blog-prose');
            return {position: getComputedStyle(nav).position, count: document.querySelectorAll('nav[aria-label="Cuprins"]').length,
                navLeft: nav.getBoundingClientRect().left, mainRight: main.getBoundingClientRect().right,
                mainWidth: main.getBoundingClientRect().width, proseLimit: getComputedStyle(prose).maxWidth,
                inFlow: intro.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING && nav.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING};
        }''')))
        await browser.close()
asyncio.run(check())
`], { input: JSON.stringify({ width, html, css }), encoding: "utf8", timeout: 12000 });
    const layout = JSON.parse(result) as { position: string; count: number; navLeft: number; mainRight: number; mainWidth: number; proseLimit: string; inFlow: number };
    expect(layout.count).toBe(1);
    if (width >= 1280) {
      expect(layout.position).toBe("sticky");
      expect(layout.navLeft).toBeGreaterThan(layout.mainRight);
      expect(layout.mainWidth).toBeGreaterThanOrEqual(680);
      expect(layout.proseLimit).not.toBe("none");
    } else {
      expect(layout.position).toBe("static");
      expect(layout.inFlow).toBeTruthy();
    }
  });
});

describe("bara de citire", () => {
  it("umplerea folosește doar transform (scaleX), fără tranziție și fără proprietăți de layout animate", () => {
    const fill = rule(".read-bar__fill");
    expect(fill).toContain("transform: scaleX(var(--progress, 0));");
    expect(fill).toContain("transform-origin: left;");
    expect(fill).not.toMatch(/transition|animation/);
    expect(rule(".read-bar")).not.toMatch(/transition|animation/);
    expect(reducedCss).toContain(".read-bar { display: none; }");
  });

  it("calculează progresul din poziția articolului", () => {
    expect(readingProgress({ top: 300, height: 2800 }, 800)).toBe(0);
    expect(readingProgress({ top: -1000, height: 2800 }, 800)).toBe(0.5);
    expect(readingProgress({ top: -5000, height: 2800 }, 800)).toBe(1);
    expect(readingProgress({ top: -10, height: 400 }, 800)).toBe(1);
  });

  it("scrie doar --progress pe bară la derulare", () => {
    let top = 0;
    act(() => root!.render(<article><ReadingBar /></article>));
    vi.spyOn(host.querySelector("article")!, "getBoundingClientRect").mockImplementation(() => ({ top, height: 2800 }) as DOMRect);
    const bar = host.querySelector<HTMLElement>(".read-bar")!;
    top = -500;
    scroll();
    expect(bar.getAttribute("style")).toBe("--progress: 0.2500;");
    top = -2000;
    scroll();
    expect(bar.getAttribute("style")).toBe("--progress: 1.0000;");
  });

  it("la mișcare redusă nu urmărește derularea", () => {
    reduced = true;
    const listen = vi.spyOn(window, "addEventListener");
    act(() => root!.render(<article><ReadingBar /></article>));
    scroll();
    expect(host.querySelector(".read-bar")!.hasAttribute("style")).toBe(false);
    expect(listen.mock.calls.some(([type]) => type === "scroll")).toBe(false);
  });
});

describe("cuprinsul", () => {
  const TOC = [{ id: "a", text: "Prima" }, { id: "b", text: "A doua" }, { id: "c", text: "A treia" }];

  it("alege ultima secțiune trecută de marginea de sus", () => {
    expect(TOC_OFFSET_PX).toBe(120);
    expect(currentHeading([{ id: "a", top: 400 }, { id: "b", top: 900 }])).toBeNull();
    expect(currentHeading([{ id: "a", top: -300 }, { id: "b", top: 120 }, { id: "c", top: 700 }])).toBe("b");
  });

  it("marchează secțiunea curentă pe măsură ce se derulează, fără să schimbe linkurile", () => {
    const tops: Record<string, number> = { a: 500, b: 1200, c: 1900 };
    act(() => root!.render(<div><ArticleToc toc={TOC} />{TOC.map((item) => <h2 key={item.id} id={item.id}>{item.text}</h2>)}</div>));
    for (const item of TOC) vi.spyOn(document.getElementById(item.id)!, "getBoundingClientRect").mockImplementation(() => ({ top: tops[item.id] }) as DOMRect);
    const current = () => [...host.querySelectorAll("a[aria-current]")].map((a) => a.getAttribute("href"));
    scroll();
    expect(current()).toEqual([]);
    Object.assign(tops, { a: -200, b: 100, c: 800 });
    scroll();
    expect(current()).toEqual(["#b"]);
    expect([...host.querySelectorAll("nav a")].map((a) => a.getAttribute("href"))).toEqual(["#a", "#b", "#c"]);
    expect(rule(".toc-link::before")).toContain("transition: opacity var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out);");
  });

  it("nu apare fără secțiuni", () => {
    expect(renderToStaticMarkup(<ArticleToc toc={[]} />)).toBe("");
  });
});
