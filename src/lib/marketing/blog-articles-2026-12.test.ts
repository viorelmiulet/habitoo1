import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BLOG_ARTICLES_2026_12 as ARTICLES, BLOG_ARTICLES_2026_12_REVISION } from "./blog-articles-2026-12";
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
  "Activarea și conectarea portalurilor, abonamentul, rolurile echipei, exporturile din rapoarte și editarea textului unui contract se fac pe site.",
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
// NM1 (24 decembrie 2026): numele din Google Play s-a schimbat; migrarea inițială păstrează numele de atunci.
const OLD_APP_NAME = "„Habitoo: CRM imobiliar”";
const NEW_APP_NAME = "„Habitoo CRM imobiliar AI”";
// TX1 (29 decembrie 2026): aplicația din Google Play face și contracte și rapoarte; migrarea inițială păstrează textele de atunci.
const TX1: [string, string][] = [
  ["Pe site faci restul: setările agenției, echipa, activarea portalurilor, contractele și rapoartele. Site-ul funcționează și în browserul telefonului, fără instalare.",
    "Tot din aplicație pregătești și semnezi contracte și vezi rapoartele, comisioanele și obiectivele. Pe site rămân activarea și conectarea portalurilor, abonamentul, rolurile echipei, exporturile din rapoarte și editarea textului unui contract. Site-ul funcționează și în browserul telefonului, fără instalare."],
  ["Setările agenției, echipa, activarea portalurilor, contractele și rapoartele se fac pe site, care funcționează și în browserul telefonului.",
    "Activarea și conectarea portalurilor, abonamentul, rolurile echipei, exporturile din rapoarte și editarea textului unui contract se fac pe site, care funcționează și în browserul telefonului."],
  ["Setările agenției, echipa, activarea portalurilor, contractele și rapoartele se fac pe site.",
    "Activarea și conectarea portalurilor, abonamentul, rolurile echipei, exporturile din rapoarte și editarea textului unui contract se fac pe site."],
];
const asFirstInserted = (value: string) => TX1.reduce((text, [old, fresh]) => text.replaceAll(fresh, old), value.replaceAll(NEW_APP_NAME, OLD_APP_NAME));
const tx1Sql = readFileSync(join("drizzle/migrations", readdirSync("drizzle/migrations").find((f) => f.includes("tx1_blog_text_corrections"))!), "utf8");
// TX2 (30 decembrie 2026): trei propoziții ale articolului despre iPhone se repetau; migrarea de publicare păstrează textul de atunci.
const TX2: [string, string][] = [
  ["Pe telefon alegi etapa dintr-o selecție, iar fiecare schimbare rămâne în istoric. Un lead sunat", "Pe telefon o alegi dintr-o selecție, iar schimbarea rămâne în istoric. Un lead sunat"],
  ["schimbi etapa dintr-o selecție. Detalii găsești pe pagina [Habitoo în browserul telefonului]", "schimbi etapa dintr-o selecție. Mai multe vezi pe pagina [Habitoo în browserul telefonului]"],
  ["Aplicația Habitoo pentru iPhone urmează să apară în App Store. Va avea aceleași funcții", "Aplicația pentru iPhone va avea aceleași funcții"],
];
const asFirstPublished = (value: string) => TX2.reduce((text, [old, fresh]) => text.replaceAll(fresh, old), value);
const tx2Sql = readFileSync(join("drizzle/migrations", readdirSync("drizzle/migrations").find((f) => f.includes("tx2_blog_repeated_text"))!), "utf8");
const nameMigrationFile = readdirSync("drizzle/migrations").find((f) => f.includes("nm1_blog_android_app_name"))!;
const nameSql = readFileSync(join("drizzle/migrations", nameMigrationFile), "utf8");

describe("articolul de blog din 23 decembrie 2026", () => {
  it("este primul din cele două articole ale registrului, cu datele aprobate", () => {
    expect(ARTICLES).toHaveLength(2);
    expect(article.slug).toBe(SLUG);
    expect(article.title).toBe("CRM imobiliar pe telefon: o zi de lucru cu aplicația Habitoo pentru Android");
    expect(article.excerpt).toBe("Habitoo are aplicație pentru Android. Vezi cum arată o zi de lucru din telefon: programul zilei, lead-uri, poze, publicare pe portaluri și ce rămâne de făcut pe site.");
    expect(article.seo_title).toBe("CRM imobiliar pe telefon: o zi de lucru din aplicație");
    expect(article.seo_description).toBe("Cum lucrezi de pe teren cu un CRM imobiliar pe telefon: programul zilei, lead-uri, poze și publicare pe portaluri, din aplicația Habitoo pentru Android.");
    expect(article.category).toBe("CRM");
    expect(article.legalNote).toBe(false);
    expect(article.readingMinutes).toBe(6);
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
    expect(sql).toContain(quoted(asFirstInserted(article.content)));
    expect(sql).toContain(quoted(article.excerpt));
    expect(sql).toContain(quoted(article.title));
    expect(sql).toContain(quoted(article.seo_title));
    expect(sql).toContain(quoted(article.seo_description));
    expect(sql).toContain(`${quoted(asFirstInserted(JSON.stringify(article.faq)))}::jsonb`);
    expect(sql).toContain(`ARRAY[${POINTS.map(asFirstInserted).map(quoted).join(",")}]::text[]`);
    // TX1 înlocuiește exact fragmentele vechi cu cele din registru.
    for (const [old, fresh] of TX1) { expect(tx1Sql).toContain(old); expect(tx1Sql).toContain(fresh); }
    expect(sql).toContain(quoted(OLD_COVER));
    expect(sql).not.toContain(NEW_COVER);
    expect(sql).toContain(`${quoted("Echipa Habitoo")},${quoted("draft")},NULL,6,`);
    expect(sql).not.toMatch(/published(?!_at)/);
    expect(sql).toContain(`WHERE NOT EXISTS (SELECT 1 FROM public.blog_posts WHERE slug = ${quoted(SLUG)})`);
    expect(sql).not.toMatch(/\b(UPDATE|DELETE)\b/);
  });

  it("numele nou al aplicației: o dată în text, o dată în întrebări, schimbat doar la acest articol", () => {
    const faq = JSON.stringify(article.faq);
    expect(article.content.split(NEW_APP_NAME)).toHaveLength(2);
    expect(faq.split(NEW_APP_NAME)).toHaveLength(2);
    expect(article.content + faq).not.toContain("Habitoo: CRM imobiliar");
    expect(article.content).toContain(`[${NEW_APP_NAME}](https://play.google.com/store/apps/details?id=com.rork.habitoocrm)`);
    const statements = nameSql.replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter(Boolean);
    expect(statements).toHaveLength(1);
    expect(statements[0]!).toContain(`replace(content, '${OLD_APP_NAME}', '${NEW_APP_NAME}')`);
    expect(statements[0]!).toContain(`replace(faq::text, '${OLD_APP_NAME}', '${NEW_APP_NAME}')::jsonb`);
    expect(statements[0]!).toContain(`WHERE slug = '${SLUG}'`);
    expect(nameSql).not.toMatch(/\b(INSERT|DELETE|status|published_at|title|excerpt)\b/);
  });

  it("coperta fără pictogramă de persoană are adresă nouă, schimbată doar la acest articol", () => {
    expect(article.cover).toBe(NEW_COVER);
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

const SLUG2 = "crm-imobiliar-pe-iphone-raspuns-rapid-la-lead-uri";
const URL2 = `https://www.habitoo.ro/blog/${SLUG2}`;
const COVER2 = `covers/${SLUG2}.webp`;
const POINTS2 = [
  "Cererile de pe portalurile conectate intră singure ca lead-uri, iar agentul responsabil primește o notificare.",
  "Înainte să suni, citești mesajul clientului și vezi proprietatea despre care a întrebat.",
  "Primul apel confirmă cererea, clarifică zona, bugetul și termenul și propune un pas următor.",
  "După apel notezi ce ai aflat, muți lead-ul în etapa potrivită și programezi pasul următor.",
  "Pe iPhone, Habitoo funcționează azi în browser, iar aplicația pentru iPhone urmează să apară în App Store.",
];
const second = ARTICLES[1]!;
const publishFile = readdirSync("drizzle/migrations").find((f) => f.includes("blg2_blog_december_articles"))!;
const publishSql = readFileSync(join("drizzle/migrations", publishFile), "utf8");
const sha = (text: string) => createHash("sha256").update(text).digest("hex");

describe("articolul de blog despre răspunsul rapid la lead-uri de pe iPhone", () => {
  it("este al doilea articol din registru, cu datele aprobate", () => {
    expect(second.slug).toBe(SLUG2);
    expect(second.title).toBe("CRM imobiliar pe iPhone: cum răspunzi la un lead în primele minute");
    expect(second.excerpt).toBe("Un lead primește răspuns în primele minute doar dacă îl vezi, îl citești și îl poți suna de pe telefon. Pașii, pe iPhone: azi în browser, în curând în aplicația Habitoo.");
    expect(second.seo_title).toBe("CRM imobiliar pe iPhone: răspuns rapid la lead-uri");
    expect(second.seo_description).toBe("Cum răspunzi la un lead imobiliar în primele minute, de pe iPhone: notificare, mesajul clientului, primul apel, etapa potrivită și pasul următor, în Habitoo.");
    expect(second.category).toBe("Vânzări");
    expect(second.legalNote).toBe(false);
    expect(second.cover).toBe(COVER2);
    expect(second.readingMinutes).toBe(6);
  });

  it("respectă lungimile SEO, numărul de întrebări și de cuvinte", () => {
    expect(second.seo_title.length).toBeLessThan(60);
    expect(second.seo_description.length).toBeGreaterThanOrEqual(140);
    expect(second.seo_description.length).toBeLessThanOrEqual(160);
    expect(second.faq).toHaveLength(5);
    const count = words(second.content + " " + second.faq.map((f) => `${f.q} ${f.a}`).join(" "));
    expect(count).toBeGreaterThanOrEqual(1200);
    expect(count).toBeLessThanOrEqual(1800);
  });

  it("nu are titlu de nivel 1, prețuri, link către App Store sau nume de alte CRM-uri", () => {
    expect(second.content).not.toMatch(/^#\s/m);
    expect(second.content).not.toContain("€");
    expect(second.content).not.toContain("EUR");
    expect(second.content).not.toMatch(/(?<![\p{L}\p{N}])lei(?![\p{L}\p{N}])/iu);
    const text = JSON.stringify(second).toLowerCase();
    expect(text).not.toContain("apps.apple.com");
    for (const name of BANNED) expect(text, name).not.toContain(name);
  });

  it("linkurile spre blog duc la articole existente", () => {
    const slugs = [...second.content.matchAll(/\]\(\/blog\/([^)#?]+)\)/g)].map((m) => m[1]!);
    expect(slugs.length).toBeGreaterThanOrEqual(1);
    for (const slug of slugs) expect(BLOG_SUMMARY_POINTS[slug], slug).toBeDefined();
  });

  it("are cele cinci puncte „Pe scurt”", () => {
    expect(BLOG_SUMMARY_POINTS[SLUG2]).toEqual(POINTS2);
  });

  it("migrarea inserează articolul publicat și publică doar ciorna de Android", () => {
    expect(publishSql).toContain(quoted(asFirstPublished(second.content)));
    // TX2 înlocuiește exact fragmentele vechi cu cele din registru.
    for (const [old, fresh] of TX2) { expect(tx2Sql).toContain(old); expect(tx2Sql).toContain(fresh); expect(second.content).toContain(fresh); expect(second.content).not.toContain(old); }
    expect(publishSql).toContain(quoted(second.excerpt));
    expect(publishSql).toContain(quoted(second.title));
    expect(publishSql).toContain(quoted(second.seo_title));
    expect(publishSql).toContain(quoted(second.seo_description));
    expect(publishSql).toContain(`${quoted(JSON.stringify(second.faq))}::jsonb`);
    expect(publishSql).toContain(`ARRAY[${POINTS2.map(quoted).join(",")}]::text[],${quoted(COVER2)}`);
    expect(publishSql).toContain(`${quoted("Vânzări")},${quoted("Echipa Habitoo")},${quoted("published")},now() - interval '1 minute',6,`);
    expect(publishSql).toContain(`WHERE NOT EXISTS (SELECT 1 FROM public.blog_posts WHERE slug = ${quoted(SLUG2)})`);
    // Textul articolului conține „;”, așa că instrucțiunile se despart la sfârșitul inserării.
    const insertEnd = `WHERE NOT EXISTS (SELECT 1 FROM public.blog_posts WHERE slug = ${quoted(SLUG2)});`;
    const [insert, rest, ...extra] = publishSql.replace(/^--.*$/m, "").split(insertEnd);
    expect(extra).toHaveLength(0);
    expect(insert!.trim()).toMatch(/^INSERT INTO public\.blog_posts \(/);
    expect(insert!.match(/\bINSERT\b/g)).toHaveLength(1);
    expect(rest!.trim().replace(/\s+/g, " ")).toBe(
      `UPDATE public.blog_posts SET status = 'published', published_at = now() WHERE slug = ${quoted(SLUG)} AND status = 'draft';`,
    );
    expect(publishSql.match(/\bUPDATE\b/g)).toHaveLength(1);
    expect(publishSql).not.toMatch(/\bDELETE\b/);
    expect(publishSql).not.toContain("draft$hb$");
  });

  it("migrările anterioare ale primului articol au rămas neschimbate", () => {
    expect(sha(sql)).toBe("02cdf8fb37a0a895edd875a5a4c9eb6781e8f5a3cca7ceb13011729aad35674a");
    expect(sha(coverSql)).toBe("8d14257c9157f18ddf88d391d6bf6e0ef22f514e3f25e902e72beb2f70e306aa");
  });

  it("apare în textul pentru asistenți și în lista IndexNow", () => {
    const text = buildLlmsFullTxt();
    const section = text.slice(text.indexOf(`## ${second.title}`));
    expect(section).toContain(`Source: ${URL2}\n\nActualizat: 2026-12-23`);
    for (const point of POINTS2) expect(section).toContain(`- ${point}`);
    expect(staticContentRevisions()).toContainEqual({ url: URL2, revision: "2026-12-23" });
  });
});
