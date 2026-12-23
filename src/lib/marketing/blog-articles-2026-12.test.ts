import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BLOG_ARTICLES_2026_12 as ARTICLES, BLOG_ARTICLES_2026_12_COVER, BLOG_ARTICLES_2026_12_REVISION } from "./blog-articles-2026-12";
import { BLOG_SUMMARY_POINTS } from "./blog-summary-points";
import { staticContentRevisions } from "./indexnow";
import { buildLlmsFullTxt } from "./llms-full";

const SLUG = "crm-imobiliar-pe-telefon-aplicatia-habitoo-android";
const URL = `https://www.habitoo.ro/blog/${SLUG}`;
const BANNED = ["immoflux", "rebs", "crmrebs", "realvia", "hubspot", "salesforce", "zoho", "pipedrive", "imoeasy", "bitrix", "monday.com", "propertybase", "kvcore", "follow up boss", "agentimage"];
const POINTS = [
  "Aplicația Habitoo pentru Android este disponibilă în Google Play și se folosește cu același cont ca pe site.",
  "Ecranul „Azi” arată următoarea vizionare și programul zilei, cu traseu și apel dintr-o atingere.",
  "Lead-urile sunt grupate pe etape, iar din fișa clientului suni sau scrii pe WhatsApp.",
  "Adaugi poze din telefon, bifezi portalurile și apeși „Publică”.",
  "Setările agenției, echipa, activarea portalurilor, contractele și rapoartele se fac pe site.",
];
// Aceeași numărătoare ca în src/routes/-blog-articles-2026-11.test.ts.
const words = (s: string) => s.replace(/[#*>[\]()]/g, " ").split(/\s+/).filter(Boolean).length;
const article = ARTICLES[0]!;
const migrationFile = readdirSync("drizzle/migrations").find((f) => f.includes("blg1_blog_article"))!;
const sql = readFileSync(join("drizzle/migrations", migrationFile), "utf8");
const quoted = (value: string) => `$hb$${value}$hb$`;
const OLD_COVER = `covers/${SLUG}.webp`;
const NEW_COVER = `covers/${SLUG}-v2.webp`;
const coverMigrationFile = readdirSync("drizzle/migrations").find((f) => f.includes("cov1_blog_android_cover"))!;
const coverSql = readFileSync(join("drizzle/migrations", coverMigrationFile), "utf8");

describe("articolul de blog din 23 decembrie 2026", () => {
  it("registrul are un singur articol, cu datele aprobate", () => {
    expect(ARTICLES).toHaveLength(1);
    expect(article.slug).toBe(SLUG);
    expect(article.title).toBe("CRM imobiliar pe telefon: o zi de lucru cu aplicația Habitoo pentru Android");
    expect(article.excerpt).toBe("Habitoo are aplicație pentru Android. Vezi cum arată o zi de lucru din telefon: programul zilei, lead-uri, poze, publicare pe portaluri și ce rămâne de făcut pe site.");
    expect(article.seo_title).toBe("CRM imobiliar pe telefon: o zi de lucru din aplicație");
    expect(article.seo_description).toBe("Cum lucrezi de pe teren cu un CRM imobiliar pe telefon: programul zilei, lead-uri, poze și publicare pe portaluri, din aplicația Habitoo pentru Android.");
    expect(article.category).toBe("CRM");
    expect(article.legalNote).toBe(false);
    expect(BLOG_ARTICLES_2026_12_REVISION).toBe("2026-12-23");
  });

  it("respectă lungimile SEO, numărul de întrebări și de cuvinte", () => {
    expect(article.seo_title.length).toBeLessThan(60);
    expect(article.seo_description.length).toBeGreaterThanOrEqual(140);
    expect(article.seo_description.length).toBeLessThanOrEqual(160);
    expect(article.faq).toHaveLength(5);
    const count = words(article.content + " " + article.faq.map((f) => `${f.q} ${f.a}`).join(" "));
    expect(count).toBeGreaterThanOrEqual(1200);
    expect(count).toBeLessThanOrEqual(1800);
  });

  it("nu are titlu de nivel 1, prețuri sau nume de alte CRM-uri", () => {
    expect(article.content).not.toMatch(/^#\s/m);
    expect(article.content).not.toContain("€");
    expect(article.content).not.toContain("EUR");
    expect(article.content).not.toMatch(/(?<![\p{L}\p{N}])lei(?![\p{L}\p{N}])/iu);
    expect("zilei").not.toMatch(/(?<![\p{L}\p{N}])lei(?![\p{L}\p{N}])/iu);
    const text = JSON.stringify(article).toLowerCase();
    for (const name of BANNED) expect(text, name).not.toContain(name);
  });

  it("linkurile spre blog duc la articole existente", () => {
    const slugs = [...article.content.matchAll(/\]\(\/blog\/([^)#?]+)\)/g)].map((m) => m[1]!);
    expect(slugs.length).toBeGreaterThanOrEqual(1);
    for (const slug of slugs) expect(BLOG_SUMMARY_POINTS[slug], slug).toBeDefined();
  });

  it("are cele cinci puncte „Pe scurt”", () => {
    expect(BLOG_SUMMARY_POINTS[SLUG]).toEqual(POINTS);
  });

  it("migrarea inserează exact textele din registru, ca ciornă", () => {
    expect(sql).toContain(quoted(article.content));
    expect(sql).toContain(quoted(article.excerpt));
    expect(sql).toContain(quoted(article.title));
    expect(sql).toContain(quoted(article.seo_title));
    expect(sql).toContain(quoted(article.seo_description));
    expect(sql).toContain(`${quoted(JSON.stringify(article.faq))}::jsonb`);
    expect(sql).toContain(`ARRAY[${POINTS.map(quoted).join(",")}]::text[]`);
    expect(sql).toContain(quoted(OLD_COVER));
    expect(sql).not.toContain(NEW_COVER);
    expect(sql).toContain(`${quoted("Echipa Habitoo")},${quoted("draft")},NULL,6,`);
    expect(sql).not.toMatch(/published(?!_at)/);
    expect(sql).toContain(`WHERE NOT EXISTS (SELECT 1 FROM public.blog_posts WHERE slug = ${quoted(SLUG)})`);
    expect(sql).not.toMatch(/\b(UPDATE|DELETE)\b/);
  });

  it("coperta fără pictogramă de persoană are adresă nouă, schimbată doar la acest articol", () => {
    expect(BLOG_ARTICLES_2026_12_COVER).toBe(NEW_COVER);
    const statements = coverSql.replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter(Boolean);
    expect(statements).toHaveLength(1);
    expect(statements[0]!.replace(/\s+/g, " ")).toBe(
      `UPDATE public.blog_posts SET cover_image_url = ${quoted(NEW_COVER)} WHERE slug = ${quoted(SLUG)} AND cover_image_url = ${quoted(OLD_COVER)}`,
    );
    expect(coverSql.match(/\bUPDATE\b/g)).toHaveLength(1);
    expect(coverSql).not.toMatch(/\b(INSERT|DELETE|status|published_at|content)\b/);
  });

  it("apare în textul pentru asistenți și în lista IndexNow", () => {
    const text = buildLlmsFullTxt();
    const section = text.slice(text.indexOf(`## ${article.title}`));
    expect(section).toContain(`Source: ${URL}\n\nActualizat: 2026-12-23`);
    for (const point of POINTS) expect(section).toContain(`- ${point}`);
    expect(staticContentRevisions()).toContainEqual({ url: URL, revision: "2026-12-23" });
  });
});
