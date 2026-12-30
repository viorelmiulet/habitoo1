import { existsSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { blogCoverUrl } from "@/lib/blog";
import { blogShareFallbackUrl, blogShareImageUrl } from "@/lib/blog-share-image";

vi.mock("@/lib/blog.functions", () => ({ getPublishedBlogPost: vi.fn() }));

const SITE = "https://www.habitoo.ro";
const post = {
  id: "805f8b9c-44fa-446c-a9bf-b0bd29199c14", slug: "articol", title: "Articol", excerpt: "Rezumatul articolului.",
  content: "", contentHtml: "<p>Text</p>", cover_image_url: blogCoverUrl("covers/articol.webp"), category: "Contracte",
  author_name: "Habitoo CRM", status: "published", published_at: "2026-11-21T20:00:00.000Z", reading_minutes: 3,
  seo_title: null, seo_description: null, faq: [], created_at: "2026-11-21T20:00:00.000Z", updated_at: "2026-12-08T07:00:00.000Z",
};

describe("coperțile articolelor de blog", () => {
  it("o copertă salvată în storage se servește de pe site", () => {
    expect(blogCoverUrl("covers/articol.webp")).toBe("/api/public/blog-media/covers/articol.webp");
  });

  it("og:image și twitter:image indică imaginea de distribuire a articolului", async () => {
    const { Route } = await import("@/routes/blog.$slug");
    const head = (Route.options.head as (ctx: unknown) => { meta: Record<string, string>[] })({ loaderData: { post, similar: [] } });
    const expected = blogShareImageUrl(SITE, post.id, post.updated_at);
    expect(expected).toBe(`${SITE}/api/public/blog-og/${post.id}.png?v=${new Date(post.updated_at).getTime()}`);
    expect(head.meta.find((m) => m["property"] === "og:image")?.["content"]).toBe(expected);
    expect(head.meta.find((m) => m["name"] === "twitter:image")?.["content"]).toBe(expected);
  });

  it("fără imagine de distribuire salvată, se folosește imaginea blogului, făcută tot dintr-o copertă", () => {
    expect(blogShareFallbackUrl(SITE)).toBe(`${SITE}/assets/page-og/blog.jpg`);
    expect(existsSync("public/assets/page-og/blog.jpg")).toBe(true);
  });
});
