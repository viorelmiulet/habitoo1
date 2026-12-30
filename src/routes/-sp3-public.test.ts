import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BLOG_CATEGORY_GLYPHS, BLOG_COVERS, BLOG_DEFAULT_GLYPH, blogCategoryGlyph, blogCover, blogStaticShareImage } from "@/lib/marketing/blog-covers";
import { GLOSSARY, glossaryAnchor, matchesGlossarySearch } from "@/lib/marketing/glossary";
import { PAGE_COVERS } from "@/lib/marketing/page-covers";

const BASE = "http://localhost:8080";
const SITE = /https:\/\/www\.habitoo\.ro/;

async function sitemap(name: string): Promise<string[]> {
  const xml = await (await fetch(`${BASE}/sitemap-${name}.xml`)).text();
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => (m[1] ?? "").replace(SITE, "") || "/");
}

/** Cereri puține deodată, ca serverul de dezvoltare să nu fie înecat. */
async function each<T>(items: string[], run: (path: string) => Promise<T>, width = 6): Promise<T[]> {
  const out: T[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: width }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await run(items[i]!);
    }
  }));
  return out;
}

const ogImage = (html: string) => /<meta[^>]*property="og:image"[^>]*content="([^"]+)"/.exec(html)?.[1] ?? "";
/** Lățimea și înălțimea unui JPEG, citite din antetul SOF. */
function jpegSize(file: string): [number, number] {
  const b = readFileSync(file);
  for (let i = 2; i < b.length - 9; ) {
    const marker = b[i + 1]!;
    const size = b.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + size;
  }
  return [0, 0];
}

describe("SP3 — adresele din cele patru sitemap-uri", () => {
  it("fiecare adresă răspunde 200 și are un singur H1", async () => {
    const groups = await Promise.all(["pages", "blog", "agentii", "oferte"].map(sitemap));
    for (const group of groups) expect(group.length).toBeGreaterThan(0);
    const bad: string[] = [];
    await each(groups.flat(), async (path) => {
      const res = await fetch(`${BASE}${path}`);
      const html = await res.text();
      if (res.status !== 200 || (html.match(/<h1[\s>]/g) ?? []).length !== 1) bad.push(`${path} ${res.status}`);
    });
    expect(bad).toEqual([]);
  }, 600_000);
});

describe("SP3 — imaginea de distribuire", () => {
  it("fiecare pagină și articol are una făcută din copertă, 1200 pe 630, care există", async () => {
    const paths = [...(await sitemap("pages")), ...(await sitemap("blog"))];
    const seen = new Map<string, string>();
    await each(paths, async (path) => {
      const image = ogImage(await (await fetch(`${BASE}${path}`)).text());
      expect(image, path).toMatch(/^https:\/\/www\.habitoo\.ro\/assets\/(page-og|blog-og)\/[a-z0-9-]+\.jpg\?v=[0-9a-f]{16}$/);
      const file = `public${new URL(image).pathname}`;
      expect(existsSync(file), `${path} → ${file}`).toBe(true);
      expect(jpegSize(file), file).toEqual([1200, 630]);
      expect(seen.get(file), `${file} folosită de două pagini`).toBeUndefined();
      seen.set(file, path);
    });
    expect(seen.size).toBe(paths.length);
  }, 300_000);

  it("ofertele își păstrează poza lor", async () => {
    const [first] = await sitemap("oferte");
    const image = ogImage(await (await fetch(`${BASE}${first}`)).text());
    expect(image).not.toMatch(/\/assets\/(page-og|blog-og)\//);
    expect(image.length).toBeGreaterThan(0);
  }, 30_000);
});

describe("SP3 — coperțile articolelor", () => {
  it("fiecare articol publicat are coperta lui, fără două la fel", async () => {
    const slugs = (await sitemap("blog")).map((path) => path.replace("/blog/", ""));
    for (const slug of slugs) {
      expect(BLOG_COVERS[slug], slug).toBeDefined();
      expect(blogStaticShareImage(slug)).toBe(`/assets/blog-og/${slug}.jpg`);
    }
    const glyphs = Object.values(BLOG_COVERS).map((cover) => cover.glyph);
    expect(new Set(glyphs).size).toBe(glyphs.length);
    const titles = Object.values(BLOG_COVERS).map((cover) => JSON.stringify(cover));
    expect(new Set(titles).size).toBe(titles.length);
  }, 30_000);

  it("un articol nou, fără copertă aleasă, primește una după categorie", () => {
    const made = blogCover({ slug: "articol-inventat", title: "Un articol inventat", category: "Contracte" });
    expect(made.glyph).toBe("con");
    expect(Object.values(BLOG_CATEGORY_GLYPHS)).toContain("con");
    expect(JSON.stringify(made)).toContain("Un articol inventat");
    expect(blogStaticShareImage("articol-inventat")).toBeNull();
    expect(blogCategoryGlyph("O categorie care nu există")).toBe(BLOG_DEFAULT_GLYPH);
  });

  it("paginile cu copertă nu împart același desen", () => {
    const glyphs = Object.values(PAGE_COVERS).map((cover) => cover.glyph);
    expect(new Set(glyphs).size).toBe(glyphs.length);
  });
});

describe("SP3 — dicționarul", () => {
  it("un link vechi spre un termen ajunge la el", async () => {
    const html = await (await fetch(`${BASE}/dictionar-imobiliar`)).text();
    for (const item of GLOSSARY) expect(html, item.term).toContain(`id="${glossaryAnchor(item.term)}"`);
    expect(glossaryAnchor("Carte funciară")).toBe("carte-funciara");
    expect(html).toContain('id="carte-funciara"');
  }, 30_000);

  it("căutarea găsește termenul cu și fără diacritice", () => {
    const item = GLOSSARY.find((g) => g.term === "Carte funciară")!;
    expect(matchesGlossarySearch(item, "funciara")).toBe(true);
    expect(matchesGlossarySearch(item, "FUNCIARĂ")).toBe(true);
    expect(matchesGlossarySearch(item, "  ")).toBe(true);
    expect(matchesGlossarySearch(item, "zzzz")).toBe(false);
  });
});

describe("SP3 — paginile fără copertă și pozele vechi", () => {
  it("Termenii, Politica și pagina negăsită au cadrul nou, fără copertă", async () => {
    for (const path of ["/termeni", "/politica-de-confidentialitate"]) {
      const html = await (await fetch(`${BASE}${path}`)).text();
      expect(html, path).toContain("sp-legal");
      expect(html, path).not.toContain('class="sp-cv');
    }
    const missing = await fetch(`${BASE}/o-pagina-care-nu-exista`);
    const html = await missing.text();
    expect(missing.status).toBe(404);
    expect(html).toContain("Pagina nu a fost găsită");
    expect(html).toContain("sp-miss");
    expect(html).not.toContain('class="sp-cv');
  }, 30_000);

  it("pozele și piesele vechi nu mai sunt în proiect", () => {
    for (const file of ["src/components/marketing/PublicPhotoHeading.tsx", "src/components/marketing/CtaBand.tsx", "src/components/marketing/mockups/PipelineMock.tsx", "src/assets/public-photos/blog-og.jpg.asset.json"]) {
      expect(existsSync(file), file).toBe(false);
    }
  });
});
