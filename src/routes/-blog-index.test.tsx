import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (orig) => {
  const actual = await orig<typeof import("@tanstack/react-router")>();
  const Link = ({ children, to, params, search: _s, ...rest }: Record<string, unknown>) => {
    const slug = (params as { slug?: string } | undefined)?.slug;
    return <a href={slug ? String(to).replace("$slug", slug) : String(to)} {...rest}>{children as never}</a>;
  };
  return { ...actual, Link, useLocation: () => ({ pathname: "/blog" }) };
});
vi.mock("@/components/marketing/PublicLayout", () => ({ PublicLayout: ({ children }: { children: unknown }) => <main>{children as never}</main> }));

import type { BlogPost } from "@/lib/blog";
import { buildRssXml } from "@/lib/blog-discovery";
import { blogIndexGroups, relatedPosts } from "@/lib/marketing/blog-aeo";
import { Route } from "@/routes/blog.index";
import { Route as RssRedirect } from "@/routes/rss[.]xml";

/** Articole fictive: 14, cu o categorie mare, două mici și trei cu un singur articol. */
const categories = ["CRM", "CRM", "CRM", "CRM", "CRM", "Vânzări", "Vânzări", "Carieră", "Carieră", "Carieră", "Negociere", "Portaluri", "Agenție", "CRM"];
const posts = categories.map((category, index) => ({
  id: `id-${index}`, slug: `articol-${index}`, title: `Articol de test ${index}`, excerpt: `Rezumat ${index}.`, category,
  cover_image_url: index % 2 ? `https://exemplu.test/coperta-${index}.webp` : null, reading_minutes: 4,
  published_at: new Date(Date.UTC(2026, 11, 20 - index)).toISOString(), updated_at: new Date(Date.UTC(2026, 11, 21 - index)).toISOString(),
})) as unknown as BlogPost[];

const Page = Route.options.component as unknown as (() => React.JSX.Element) & { preload?: () => Promise<unknown> };
await Page.preload?.();
(Route as unknown as { useLoaderData: () => BlogPost[] }).useLoaderData = () => posts;
const html = renderToString(<Page />);

describe("/blog (SSR)", () => {
  it("are în HTML linkul fiecărui articol publicat, sub „Toate articolele”", () => {
    const section = html.slice(html.indexOf(">Toate articolele</h2>"));
    expect(section.length).toBeGreaterThan(100);
    for (const post of posts) expect(section, post.slug).toContain(`href="/blog/${post.slug}"`);
    expect((section.match(/href="\/blog\/articol-\d+"/g) ?? []).length).toBe(posts.length);
    const h3 = [...section.matchAll(/<h3[^>]*>([^<]*)<\/h3>/g)].map((match) => match[1]);
    expect(h3).toEqual(blogIndexGroups(posts).map((group) => group.category));
    expect(new Set(h3).size).toBe(h3.length);
  });

  it("păstrează grila, filtrele și butonul, iar fiecare card are coperta lui desenată, fără poză", () => {
    expect(html).toContain("Încarcă mai multe");
    expect(html).toContain('aria-label="Filtrează după categorie"');
    // Primul articol este cel mare, urmat de nouă în grilă; fiecare are o copertă desenată în cod.
    expect(html.match(/<article class="sp-thumb sp-big"/g)).toHaveLength(1);
    expect(html.match(/<article class="sp-thumb"/g)).toHaveLength(9);
    expect(html.match(/class="sp-cv"[^>]*role="img"/g)).toHaveLength(10);
    expect(html).not.toMatch(/<img[^>]*coperta-\d+\.webp/);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
  });
});

describe("articole recomandate", () => {
  const scenarios: Pick<BlogPost, "id" | "title" | "category">[][] = [
    posts,
    posts.slice(0, 2),
    ["A", "A", "A", "A", "A", "B"].map((category, index) => ({ id: `s-${index}`, title: `t${index}`, category })),
    ["A", "B", "C", "D", "E"].map((category, index) => ({ id: `u-${index}`, title: `t${index}`, category })),
  ];

  it.each(scenarios.map((list, index) => [index, list] as const))("lista %i: fără articolul curent, fără dubluri, fiecare recomandat cel puțin o dată", (_index, list) => {
    const recommended = new Set<string>();
    for (const post of list) {
      const picks = relatedPosts(post, list, 3);
      const ids = picks.map((pick) => pick.id);
      expect(ids).not.toContain(post.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toHaveLength(Math.min(3, list.length - 1));
      expect(relatedPosts(post, [...list], 3).map((pick) => pick.id)).toEqual(ids);
      expect(relatedPosts(post, list.filter((item) => item.id !== post.id), 3).every((pick) => pick.id !== post.id)).toBe(true);
      for (const id of ids) recommended.add(id);
    }
    expect([...recommended].sort()).toEqual(list.map((item) => item.id).sort());
  });

  it("alege întâi din aceeași categorie, apoi completează din altele", () => {
    const post = posts[7]!; // „Carieră”, cu încă două articole în categorie
    const picks = relatedPosts(post, posts, 3);
    expect(picks.slice(0, 2).every((pick) => pick.category === "Carieră")).toBe(true);
    expect(picks[2]?.category).not.toBe("Carieră");
    expect(relatedPosts(posts[10]!, posts, 3).every((pick) => pick.category !== "Negociere")).toBe(true);
  });
});

describe("rss", () => {
  const xml = buildRssXml(posts.map((post) => ({ slug: post.slug, title: post.title, excerpt: post.excerpt, status: "published", published_at: post.published_at, updated_at: post.updated_at })) as never, new Date("2026-12-25T12:00:00Z"));

  it("are atom:link rel=self și lastBuildDate din cel mai nou articol", () => {
    expect(xml).toContain('<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">');
    expect(xml).toMatch(/<atom:link href="https:\/\/www\.[^"]+\/blog\/rss\.xml" rel="self" type="application\/rss\+xml" \/>/);
    expect(xml).toContain(`<lastBuildDate>${new Date(Date.UTC(2026, 11, 20)).toUTCString()}</lastBuildDate>`);
    expect(buildRssXml([], new Date("2026-12-25T12:00:00Z"))).not.toContain("lastBuildDate");
  });

  it("/rss.xml trimite 301 către /blog/rss.xml", () => {
    const get = (RssRedirect.options as unknown as { server: { handlers: { GET: (context: { request: Request }) => Response } } }).server.handlers.GET;
    const response = get({ request: new Request("https://www.exemplu.test/rss.xml") });
    expect(response.status).toBe(301);
    expect(response.headers.get("Location")).toBe("https://www.exemplu.test/blog/rss.xml");
  });
});
