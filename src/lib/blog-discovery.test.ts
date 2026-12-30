import { thousands } from "@/lib/ro-numbers";
import { describe, expect, it } from "vitest";
import { BLOG_SITE_URL, buildLlmsTxt, buildSitemapXml, type DiscoverableBlogPost } from "@/lib/blog-discovery";
import { contentModified } from "@/lib/marketing/content-revisions";
import { PLAN_KEYS, PLAN_LABELS, PLAN_PRICES, annualDiscountPercent, planLlmsLine, publicPlanSeats } from "@/lib/marketing/plan-copy";
import { INTEGRATION_PAGES } from "@/lib/portals/integration-pages";

const base = { title: "Articol", excerpt: "Rezumat", updated_at: "2026-10-04T12:00:00.000Z" };

describe("sitemap blog", () => {
  // Data din sitemap este revizia editorială a paginii (`contentModified`), nu o dată
  // scrisă de mână în test și nu momentul generării: rămâne aceeași la două generări diferite.
  const lastmodOf = (xml: string, path: string) => {
    const block = xml.split("<url>").find((part) => part.includes(`<loc>${BLOG_SITE_URL}${path}</loc>`));
    expect(block, path).toBeDefined();
    return /<lastmod>([^<]+)<\/lastmod>/.exec(block ?? "")?.[1];
  };
  const expectEditorialDate = (path: string) => {
    const revision = contentModified(path);
    expect(revision, path).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const first = lastmodOf(buildSitemapXml([], new Date("2026-11-01T12:00:00Z")), path);
    const later = lastmodOf(buildSitemapXml([], new Date("2027-03-15T08:30:00Z")), path);
    expect(first, path).toBe(revision);
    expect(later, path).toBe(revision);
  };
  it("keeps the collaboration page creation date on later sitemap requests", () => {
    expectEditorialDate("/colaborare-intre-agentii");
  });
  it("keeps the public ACP creation date when the sitemap regenerates", () => {
    expectEditorialDate("/analiza-comparativa-de-piata");
  });
  it("dates the new public owner page by its content change, never regeneration time", () => {
    expectEditorialDate("/anunturi-proprietari");
    expectEditorialDate("/preturi");
  });
  it("include numai articole publicate, fără ciorne sau publicări viitoare", () => {
    const posts: DiscoverableBlogPost[] = [
      { ...base, slug: "publicat", status: "published", published_at: "2026-10-03T12:00:00.000Z" },
      { ...base, slug: "ciorna", status: "draft", published_at: null },
      { ...base, slug: "programat", status: "published", published_at: "2026-10-05T12:00:00.000Z" },
    ];
    const xml = buildSitemapXml(posts, new Date("2026-10-04T17:00:00.000Z"));
    expect(xml).toContain("https://www.habitoo.ro/blog/publicat");
    expect(xml).not.toContain("/blog/ciorna");
    expect(xml).not.toContain("/blog/programat");
  });
});

describe("llms public", () => {
  const now = new Date("2026-10-25T20:12:00Z");
  const stats = { owner_sources: [{ source: "storia", count: 388 }, { source: "anuntul", count: 620 }, { source: "olx", count: 0 }], market_active: 8056 };
  const build = (partners = false) => buildLlmsTxt([], now, partners, stats);
  it("excludes Facebook listings from the public owner total and number of sources", () => {
    const text = buildLlmsTxt([], now, false, { ...stats, owner_sources: [...stats.owner_sources, { source: "facebook", count: 99 }] });
    const counts = /Habitoo avea ([\d.]+) anunțuri active de la proprietari, din (\d+) surse/.exec(text);
    expect(Number(counts?.[1]?.replace(".", ""))).toBe(1008);
    expect(Number(counts?.[2])).toBe(2);
  });
  it("includes collaboration in the main public discovery links", () => {
    const mainPages = build().split("## Pagini principale")[1]?.split("## Ce face Habitoo")[0];
    expect(mainPages).toContain("https://www.habitoo.ro/colaborare-intre-agentii");
  });
  it("sums positive owner sources and reads the active market count", () => {
    expect(build()).toContain("1.008 anunțuri active de la proprietari, din 2 surse: Storia.ro (388), Anuntul.ro (620)");
    expect(build()).toContain("8.056 de oferte de piață active");
  });
  it("uses the current Romanian calendar day rather than a fixed date", () => {
    expect(build()).toContain("La 25 octombrie 2026");
    expect(buildLlmsTxt([], new Date("2026-10-25T23:30:00Z"), false, stats)).toContain("La 26 octombrie 2026");
  });
  it.each(PLAN_KEYS)("keeps %s prices and seats synchronized with the price page", (key) => {
    const price = PLAN_PRICES[key];
    expect(build()).toContain(`- ${planLlmsLine(key)}`);
    expect(build()).toContain(price.monthly === null ? `${PLAN_LABELS[key]}: ${price.annualMonthly} € + TVA pe lună, facturat anual, ${price.annualMonthly * 12} € + TVA pe an, ${publicPlanSeats(key)}.` : `${PLAN_LABELS[key]}: ${price.monthly} € + TVA pe lună, ${publicPlanSeats(key)}`);
    if (price.monthly !== null) expect(build()).toContain(`${thousands(price.annualMonthly * 12)} € + TVA pe an (${price.annualMonthly} € + TVA pe lună echivalent)`);
    // Reducerea de 50% există numai la planurile cu plată lunară; Solo nu are reducere.
    expect(annualDiscountPercent(key)).toBe(key === "solo" ? null : 50);
  });
  it("lists only public published articles and eligible partners, never authors", () => {
    const posts = [
      { ...base, slug: "publicat", status: "published" as const, published_at: "2026-10-24T12:00:00Z", author_name: "Persoană Interzisă" },
      { ...base, slug: "ciorna", status: "draft" as const, published_at: null },
      { ...base, slug: "viitor", status: "published" as const, published_at: "2026-10-26T12:00:00Z" },
    ];
    const text = buildLlmsTxt(posts, now, true, stats);
    expect(text).toContain("/blog/publicat");
    expect(text).not.toContain("/blog/ciorna");
    expect(text).not.toContain("/blog/viitor");
    expect(text).not.toContain("Persoană Interzisă");
    expect(text).toContain("/agentii");
    expect(build()).not.toContain("/agentii");
    for (const portal of INTEGRATION_PAGES) expect(text).toContain(`/integrari/${portal.slug}`);
  });
});