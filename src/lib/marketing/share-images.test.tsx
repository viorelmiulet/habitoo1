// @vitest-environment jsdom
/**
 * SP6 — imaginile de distribuire sunt legate de titlu, copertă și model: testul numește orice imagine rămasă veche.
 * După schimbarea unui titlu, a unei coperte sau a modelului:  bun scripts/share-images/paths.ts | python3 scripts/share-images/shoot.py
 */
import { existsSync, readFileSync, statSync } from "node:fs";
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
vi.mock("@/lib/blog.functions", () => ({ getPublishedBlogPost: vi.fn() }));

import { FeaturePageView } from "@/components/marketing/FeaturePageView";
import { IntegrationPageView } from "@/components/marketing/IntegrationPageView";
import { PUBLIC_COVER_PATHS, SITE_URL, publicCoverFile, publicHead } from "@/components/marketing/public-head";
import { habiStandaloneSvg } from "@/lib/habi/habi-standalone";
import { HABI_COLORS } from "@/lib/habi/habi-look";
import { BLOG_COVERS } from "@/lib/marketing/blog-covers";
import { FEATURE_PAGES } from "@/lib/marketing/feature-pages";
import { SHARE_ADMIN_PORTAL, SHARE_BLOG_PATH, shareCoverSignature, shareItems } from "@/lib/marketing/share-image-inputs";
import { SHARE_MANIFEST, SHARE_MODEL, shareImageMark, shareImageMatches, shareImageStamp, sharePrint, shareTitle } from "@/lib/marketing/share-images";
import { DYNAMIC_INTEGRATION_PAGES, INTEGRATION_PAGES } from "@/lib/portals/integration-pages";

type RouteModule = { Route: { options: { component?: unknown }; useLoaderData?: () => unknown; useSearch?: () => unknown } };
type Page = (() => React.JSX.Element) & { preload?: () => Promise<unknown> };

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
  "/termeni": { load: () => import("@/routes/termeni") },
  "/politica-de-confidentialitate": { load: () => import("@/routes/politica-de-confidentialitate") },
};

/** Titlul mare al fiecărei pagini, așa cum îl scrie pagina acum. Spațiile nu contează: o trecere pe rând nou nu e alt titlu. */
const tight = (text: string) => text.replace(/\s+/g, "");
const h1 = (node: React.ReactNode) => {
  const element = document.createElement("div");
  element.innerHTML = renderToString(node).replace(/<!--.*?-->/g, "");
  return tight(element.querySelector("h1")?.textContent ?? "");
};
const literalH1 = (file: string) => tight(/<h1>([^<{]+)<\/h1>/.exec(readFileSync(file, "utf8"))?.[1] ?? "");

const titles = new Map<string, string>();
for (const [path, route] of Object.entries(ROUTES)) {
  const { Route } = await route.load();
  const Component = Route.options.component as Page;
  await Component.preload?.();
  Route.useLoaderData = () => route.data ?? [];
  Route.useSearch = () => ({});
  titles.set(path, h1(<Component />));
}
titles.set("/", literalH1("src/components/marketing/home/HomeContent.tsx"));
titles.set(SHARE_BLOG_PATH, literalH1("src/routes/blog.index.tsx"));
for (const page of FEATURE_PAGES) titles.set(`/functionalitati/${page.slug}`, h1(<FeaturePageView page={page} />));
const PORTAL_PAGES = [...INTEGRATION_PAGES, ...DYNAMIC_INTEGRATION_PAGES].filter((page, index, all) => all.findIndex((other) => other.slug === page.slug) === index);
for (const page of PORTAL_PAGES) titles.set(`/integrari/${page.slug}`, h1(<IntegrationPageView page={page} logoUrl={null} related={[]} />));

const LIVE_COUNT = new Set(["/integrari"]);
const items = shareItems();
const pageItems = items.filter((item) => !item.path.startsWith("/blog/"));
const postItems = items.filter((item) => item.path.startsWith("/blog/"));
/** Coperta din care s-a făcut imaginea: a paginii sau, la imaginea blogului, a articolului notat în `from`. */
const coverOf = (item: { path: string; file: string; cover: string }) => {
  const from = SHARE_MANIFEST[item.file]?.from;
  return item.path === SHARE_BLOG_PATH && from ? shareCoverSignature(from) : item.cover;
};
const jpeg = (file: string) => readFileSync(`public/assets/${file}`).toString("latin1");

describe("SP6 — imaginile de distribuire, legate de titlu, copertă și model", () => {
  it("sunt 83: fiecare pagină publică cu imagine proprie și fiecare articol cu copertă aleasă, fiecare notată o singură dată", () => {
    expect(items).toHaveLength(PUBLIC_COVER_PATHS.size + Object.keys(BLOG_COVERS).length);
    expect(items).toHaveLength(83);
    expect(Object.keys(SHARE_MANIFEST).sort()).toEqual(items.map((item) => item.file).sort());
  });

  it.each(items.map((item) => [item.file, item] as const))("%s: făcută din titlul, coperta și modelul de acum", (file, item) => {
    const entry = SHARE_MANIFEST[file];
    expect(entry, `${file} lipsește din listă: rulează scripts/share-images`).toBeDefined();
    expect(existsSync(`public/assets/${file}`)).toBe(true);
    // Amprenta notată este cea a titlului notat, a copertei din cod și a modelului de acum…
    expect(entry!.print, `${file} a rămas veche: coperta sau modelul s-au schimbat`).toBe(sharePrint(entry!.title, coverOf(item)));
    // …și chiar fișierul a fost făcut cu ea.
    expect(jpeg(file).includes(shareImageMark(entry!.print)), `${file} nu a fost refăcută`).toBe(true);
    expect(statSync(`public/assets/${file}`).size).toBeLessThan(200_000);
  });

  it.each(pageItems.filter((item) => item.cover !== SHARE_ADMIN_PORTAL).map((item) => [item.path, item] as const))("%s: titlul din imagine este titlul paginii", (path, item) => {
    expect(titles.get(path), `titlul paginii ${path} nu a putut fi citit`).toBeTruthy();
    // Titlul paginii Integrări numără și portalurile adăugate din administrare, pe care testul nu le are: numărul nu se compară.
    const same = (text: string) => (LIVE_COUNT.has(path) ? text.replace(/\d+/g, "N") : text);
    expect(same(tight(SHARE_MANIFEST[item.file]?.title ?? "")), `${item.file} a rămas veche: titlul paginii s-a schimbat`).toBe(same(titles.get(path) ?? ""));
  });

  it("acoperă toate paginile din cod; portalurile adăugate din administrare și articolele se verifică după titlul din baza de date, la afișare", () => {
    const admin = pageItems.filter((item) => item.cover === SHARE_ADMIN_PORTAL).map((item) => item.path);
    expect(admin.every((path) => path.startsWith("/integrari/"))).toBe(true);
    expect(admin.length).toBeLessThanOrEqual(5);
    expect(postItems).toHaveLength(Object.keys(BLOG_COVERS).length);
    expect(SHARE_MANIFEST["page-og/blog.jpg"]?.from).toMatch(/^\/blog\/[a-z0-9-]+$/);
    expect(BLOG_COVERS[(SHARE_MANIFEST["page-og/blog.jpg"]?.from ?? "").slice(6)]).toBeDefined();
  });

  it("orice schimbare de titlu, copertă sau model dă altă amprentă", () => {
    const base = sharePrint("Titlu inventat", '{"glyph":"pro"}');
    expect(base).toMatch(/^[0-9a-f]{16}$/);
    expect(sharePrint("Titlu  inventat ", '{"glyph":"pro"}')).toBe(base);
    expect(sharePrint("Titlu inventat nou", '{"glyph":"pro"}')).not.toBe(base);
    expect(sharePrint("Titlu inventat", '{"glyph":"lea"}')).not.toBe(base);
    expect(sharePrint("Titlu inventat", '{"glyph":"pro"}', "model-vechi")).not.toBe(base);
    expect(SHARE_MODEL).toBe("sp6");
    expect(new Set(Object.values(SHARE_MANIFEST).map((entry) => entry.print)).size).toBe(83);
  });

  it("adresa imaginii poartă amprenta ei, deci rețelele o reîncarcă numai când s-a schimbat", () => {
    for (const path of PUBLIC_COVER_PATHS) {
      const file = `page-og/${publicCoverFile(path)}`;
      const image = publicHead({ path, title: "T", description: "D" }).meta.find((meta) => meta["property"] === "og:image")?.["content"];
      expect(image).toBe(`${SITE_URL}/assets/${file}?v=${SHARE_MANIFEST[file]?.print}`);
    }
    expect(shareImageStamp("page-og/inventata.jpg")).toBe(SHARE_MODEL);
  });

  it("un articol folosește imaginea gata făcută numai cât titlul din ea este titlul lui; altfel, cea desenată la salvarea din administrare", async () => {
    const { Route } = await import("@/routes/blog.$slug");
    const slug = Object.keys(BLOG_COVERS)[0]!;
    const file = `blog-og/${slug}.jpg`;
    const post = {
      id: "805f8b9c-44fa-446c-a9bf-b0bd29199c14", slug, title: SHARE_MANIFEST[file]!.title, excerpt: "Rezumat inventat.", content: "", contentHtml: "<p>Text</p>",
      cover_image_url: null, category: "Ghiduri", author_name: "Echipa Habitoo", status: "published", published_at: "2026-11-21T20:00:00.000Z", reading_minutes: 3,
      seo_title: null, seo_description: null, faq: [], created_at: "2026-11-21T20:00:00.000Z", updated_at: "2026-12-08T07:00:00.000Z",
    };
    const image = (value: typeof post) => (Route.options.head as (ctx: unknown) => { meta: Record<string, string>[] })({ loaderData: { post: value, similar: [] } }).meta.find((meta) => meta["property"] === "og:image")?.["content"];
    expect(shareImageMatches(file, post.title)).toBe(true);
    expect(image(post)).toBe(`${SITE_URL}/assets/${file}?v=${SHARE_MANIFEST[file]!.print}`);
    const renamed = { ...post, title: "Titlu schimbat din administrare" };
    expect(shareImageMatches(file, renamed.title)).toBe(false);
    expect(image(renamed)).toBe(`${SITE_URL}/api/public/blog-og/${post.id}.png?v=${new Date(post.updated_at).getTime()}`);
    // Un articol nou, fără copertă aleasă, primește imaginea desenată la salvare.
    expect(image({ ...post, slug: "articol-inventat" })).toContain(`/api/public/blog-og/${post.id}.png`);
    expect(shareTitle("  Un   titlu ")).toBe("Un titlu");
  });

  it("modelul: Onest din proiect, Habi standard auriu și sigla reală, la fel în script și în imaginea desenată la salvare", () => {
    const habi = habiStandaloneSvg();
    expect(habi).toContain('data-color="aur"');
    expect(habi).toContain('data-model="cls"');
    expect(habi).toContain(HABI_COLORS.aur.a);
    expect(habi).toContain(HABI_COLORS.aur.b);
    expect(habi).not.toMatch(/color-mix|var\(/);
    expect(habi).toContain(".happy,.think{display:none}");
    const script = readFileSync("scripts/share-images/shoot.py", "utf8");
    expect(script).toContain("src/assets/fonts");
    expect(script).toContain("onest.woff2");
    expect(script).toContain("habitoo-logo-dark-480.webp.asset.json");
    expect(script).toContain('job["habi"]');
    expect(script).not.toMatch(/Manrope|Inter\b/);
    const canvas = readFileSync("src/lib/blog-share-image.ts", "utf8");
    expect(canvas).toContain("habiStandaloneDataUrl");
    expect(canvas).toContain("habitoo-logo-dark-480.webp.asset.json");
    expect(canvas).toContain("document.fonts.load(`${weight} 20px Onest`)");
    expect(canvas).toContain("blogCover({ slug: input.slug");
    expect(readFileSync("src/routes/_authenticated/superadmin.blog.index.tsx", "utf8")).toContain("renderBlogShareImage({ title: row.title, slug: row.slug");
  });
});
