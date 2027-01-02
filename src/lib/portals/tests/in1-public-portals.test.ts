/**
 * IN1: fiecare portal disponibil și public are pagină, este în lista /integrari și în sitemap; vind.ro nu trece la
 * portalurile cu cereri în CRM; numărul de portaluri vine dintr-o singură sursă; titlurile și descrierile au lungimea cerută.
 * Rândurile portalurilor din SuperAdmin de mai jos sunt cele publice din baza de date la 2 ianuarie 2027.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BLOG_SITE_URL, buildStaticSitemapXml } from "@/lib/blog-discovery";
import { publicPortalDefinition } from "@/lib/public-feed-portals.server";
import { contentModified } from "@/lib/marketing/content-revisions";
import { INTEGRATION_OVERVIEW } from "../integration-overview";
import {
  INTEGRATION_PAGES, dynamicIntegrationPages, integrationFeatures, integrationPageBySlug, integrationSlugFor, portalsLabel,
  publicLeadPortalNames, publicPortalCount, publicPortalEntries,
} from "../integration-pages";
import { PORTAL_GROUPS, PORTALS, PROMOTION_CATALOGS } from "../registry";
import DESCRIPTIONS from "./in1-public-descriptions.json";

const texts = DESCRIPTIONS as Record<string, string>;
const row = (slug: string, display_name: string, website: string, extra: Record<string, unknown> = {}) => ({
  slug, display_name, key_prefix: "hbxx_", website, logo_path: `${slug}/00000000-0000-4000-8000-000000000000.png`, xml_enabled: false,
  active: true, show_public: true, integration_mode: "api", public_description: texts[slug] ?? null, activation_mode: "approval", activation_config: {}, ...extra,
});
const PUBLIC_ROWS = [
  row("cauta-ro", "cauta.ro", "https://cauta.ro/"), row("dealalert", "DealAlert", "https://dealalert.ai", { public_description: "DealAlert preia anunțurile agențiilor din Habitoo." }),
  row("imox", "imox.ro", "https://imox.ro", { activation_mode: "portal_confirmation" }), row("propertybook-ro", "PropertyBook.ro", "https://propertybook.ro", { integration_mode: "both" }),
  row("propri-ro", "propri.ro", "https://propri.ro/"), row("vand-ro", "vand.ro", "https://vand.ro/"), row("vind-ro", "vind.ro", "https://vind.ro/"),
];
const dynamic = PUBLIC_ROWS.map((r) => publicPortalDefinition(r as never));
const dynamicPages = dynamicIntegrationPages(dynamic);
const sitemap = buildStaticSitemapXml(false, [], new Date("2027-01-02T12:00:00Z"), [], dynamicPages);
const page = (slug: string) => dynamicPages.find((p) => p.slug === slug)!;

describe("IN1 — fiecare portal disponibil și public are pagină, loc în listă și adresă în sitemap", () => {
  const availableIds = new Set([...PORTALS, ...PROMOTION_CATALOGS].filter((p) => p.status === "available").map((p) => p.id));
  const covered = new Set(PORTAL_GROUPS.filter((g) => availableIds.has(g.primary)).flatMap((g) => g.covers));
  const fixed = [...PORTALS, ...PROMOTION_CATALOGS].filter((p) => availableIds.has(p.id) || covered.has(p.id));

  it.each(fixed.map((p) => [p.id] as const))("portal fix %s", (id) => {
    const slug = integrationSlugFor(id);
    expect(slug, `${id}: fără pagină publică`).not.toBeNull();
    expect(integrationPageBySlug(slug!), `${id}: pagina lipsește`).not.toBeNull();
    expect(INTEGRATION_OVERVIEW.some((item) => item.logoIds.includes(id)), `${id}: lipsește din lista /integrari`).toBe(true);
    expect(sitemap, `${id}: lipsește din sitemap`).toContain(`<loc>${BLOG_SITE_URL}/integrari/${slug}</loc>`);
  });
  it.each(PUBLIC_ROWS.map((r) => [r.slug] as const))("portal din SuperAdmin %s", (slug) => {
    expect(dynamicPages.some((p) => p.slug === slug), `${slug}: fără pagină publică`).toBe(true);
    expect(publicPortalEntries(dynamic).some((e) => e.id === slug), `${slug}: lipsește din lista portalurilor`).toBe(true);
    expect(sitemap, `${slug}: lipsește din sitemap`).toContain(`<loc>${BLOG_SITE_URL}/integrari/${slug}</loc>`);
  });
  it("Vrexa.ro are pagină proprie, cu sigla și site-ul ei, și primește mesajele ca lead-uri", () => {
    const vrexa = integrationPageBySlug("vrexa")!;
    expect(vrexa.name).toBe("Vrexa.ro");
    expect(vrexa.website).toEqual({ href: "https://vrexa.ro", label: "vrexa.ro" });
    expect(integrationFeatures(vrexa)).toMatchObject({ direct: true, publish: true, update: true, withdraw: true, leads: true });
    expect(vrexa.activationText).toContain("activează singur portalul");
    expect(vrexa.activationText).not.toMatch(/echipa Habitoo|aprob/);
    expect(publicPortalEntries(dynamic).find((e) => e.id === "vrexa")?.slug).toBe("vrexa");
  });
  it("un portal nepublic sau dezactivat nu primește pagină", () => {
    const hidden = publicPortalDefinition({ ...PUBLIC_ROWS[6]!, show_public: false } as never);
    expect(dynamicIntegrationPages([hidden])).toEqual([]);
  });
});

describe("IN1 — vind.ro", () => {
  it("migrarea îl face public și îi dă descrierea, numai lui", () => {
    const sql = readFileSync("drizzle/migrations/0508_in1_vind_ro_public.sql", "utf8");
    expect(sql).toContain("show_public = true");
    expect(sql.match(/WHERE slug = '([^']+)'/g)).toEqual(["WHERE slug = 'vind-ro'"]);
    expect(sql).toContain(texts["vind-ro"]);
    expect(sql).not.toMatch(/\b(agency_visible|active|activation_mode|integration_mode|key_prefix)\s*=/);
  });
  it("nu apare la portalurile care trimit cereri în CRM", () => {
    expect(integrationFeatures(page("vind-ro")).leads).toBe(false);
    expect(publicLeadPortalNames(dynamic)).not.toContain("vind.ro");
    expect(publicLeadPortalNames(dynamic)).toContain("Vrexa.ro");
    expect(page("vind-ro").intro.join(" ")).toContain("vin deocamdată pe e-mailul agenției, nu în Habitoo");
  });
  it("spune ce este adevărat despre citire, fotografii, link, „+ TVA” și activare", () => {
    const text = page("vind-ro").intro.join(" ");
    for (const fact of ["o dată pe oră", "Fotografiile ajung pe portal", "linkul anunțului", "„+ TVA”", "un cont gratuit pe vind.ro", "aceeași adresă de e-mail ca în Habitoo"]) expect(text).toContain(fact);
  });
});

describe("IN1 — descrieri proprii, titluri și lungimi", () => {
  const slugs = ["vind-ro", "cauta-ro", "propri-ro", "vand-ro"];
  it("cele patru portaluri au descrieri diferite între ele, fără cifre inventate, prețuri sau termeni tehnici", () => {
    const paragraphs = slugs.flatMap((s) => page(s).intro.map((t) => t.replaceAll(page(s).name, "X")));
    expect(new Set(paragraphs).size).toBe(paragraphs.length);
    for (const s of slugs) {
      const text = page(s).intro.join(" ");
      expect(text, s).not.toMatch(/\b(API|endpoint|OAuth|JSON|XML|feed|webhook)\b/i);
      expect(text, s).not.toMatch(/\d+\s*(€|lei|EUR|RON|%)|vizitatori|utilizatori pe lună/i);
      expect(text.replace(/\b10\b/g, ""), s).not.toMatch(/\d{2,}/);
    }
  });
  it.each([...slugs.map((s) => [s, () => page(s)] as const), ["vrexa", () => integrationPageBySlug("vrexa")!] as const])("%s: titlu de cel mult 60 și descriere de 140–160 de caractere", (_slug, get) => {
    const p = get();
    expect(p.title.length).toBeGreaterThanOrEqual(25);
    expect(p.title.length).toBeLessThanOrEqual(60);
    expect(p.description.length).toBeGreaterThanOrEqual(140);
    expect(p.description.length).toBeLessThanOrEqual(160);
  });
  it("paginile schimbate au data nouă, cele neatinse o păstrează", () => {
    for (const s of ["vrexa", "imo24", "zonata", "imopedia", "imobiliare-ro", "homepitch", ...slugs]) expect(contentModified(`/integrari/${s}`), s).toBe("2027-01-02");
    expect(contentModified("/integrari")).toBe("2027-01-02");
    for (const s of ["storia", "imospot", "clickimob"]) expect(contentModified(`/integrari/${s}`), s).toBe("2026-12-29");
    for (const s of ["imove", "dealalert", "imox"]) expect(contentModified(`/integrari/${s}`), s).toBe("2026-11-17");
  });
});

describe("IN1 — activarea celor cinci portaluri corectate", () => {
  it.each(["imo24", "zonata", "imopedia", "imobiliare-ro", "homepitch"])("%s: administratorul activează singur, fără aprobarea echipei", (slug) => {
    const p = integrationPageBySlug(slug)!;
    const text = [...p.intro, p.activationText, ...p.notes, ...p.faq.flatMap((f) => [f.q, f.a])].join(" ");
    expect(p.activationText).toContain("activează singur");
    expect(text).not.toMatch(/echipa Habitoo (o |le )?(aprobă|introduce)|aprobată de echipa|cere activarea|solicită activarea/);
  });
  it("imopedia păstrează pasul portalului: datele le emite Imopedia", () => {
    expect(integrationPageBySlug("imopedia")!.activationText).toContain("support@imopedia.ro");
  });
});

describe("IN1 — numărul de portaluri", () => {
  it("este 36 cu portalurile publice de acum și vine din aceeași listă ca paginile", () => {
    expect(publicPortalCount(dynamic)).toBe(36);
    expect(portalsLabel(publicPortalCount(dynamic))).toBe("36 de portaluri");
    expect(publicPortalEntries(dynamic)).toHaveLength(36);
    expect(INTEGRATION_PAGES.length + dynamicPages.length).toBe(36); // tot 36 de pagini: două perechi au o pagină comună, iar Catalog Facebook și OLX (pachetul agenției) au pagini fără să fie numărate separat
  });
  it("niciun „34” scris de mână în fișierele site-ului", () => {
    const files: string[] = [];
    const walk = (dir: string) => { for (const name of readdirSync(dir)) { const path = join(dir, name); if (statSync(path).isDirectory()) walk(path); else if (/\.(tsx?|md|json)$/.test(name) && !name.endsWith("in1-public-portals.test.ts")) files.push(path); } };
    for (const dir of ["src/routes", "src/components/marketing", "src/lib/marketing", "src/lib/portals"]) walk(dir);
    const hits = files.filter((file) => /\b3[345](?: de)? (?:portaluri|integrări|pagini de integrare)\b/.test(readFileSync(file, "utf8")));
    expect(hits).toEqual([]);
  });
});
