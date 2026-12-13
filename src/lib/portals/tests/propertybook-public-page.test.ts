import { describe, expect, it } from "vitest";
import { dynamicPortalDefinition, type DynamicFeedPortal } from "@/lib/dynamic-feed-portals";
import {
  buildDynamicIntegrationPage, dynamicIntegrationPages, integrationFeatures, integrationPageAliasTarget,
  integrationPageText, portalsLabel, publicPortalCount, withPublicPortalCount, wordCount,
} from "@/lib/portals/integration-pages";
import { integrationJsonLd } from "@/lib/portals/integration-jsonld";
import { buildLlmsTxt, buildStaticSitemapXml } from "@/lib/blog-discovery";

const row = (extra: Partial<DynamicFeedPortal> = {}): DynamicFeedPortal => ({
  slug: "propertybook-ro", display_name: "PropertyBook.ro", key_prefix: "hbui_", website: "https://propertybook.ro",
  logo_path: "propertybook-ro/00000000-0000-0000-0000-000000000000.png",
  xml_enabled: false, active: true, show_public: true, integration_mode: "both", ...extra,
});
const pb = dynamicPortalDefinition(row());
const hidden = dynamicPortalDefinition(row({ show_public: false }));
const page = buildDynamicIntegrationPage(pb);
const text = `${integrationPageText(page)} ${page.description}`;

describe("pagina publică PropertyBook.ro", () => {
  it("are titlul cerut, adresa /integrari/propertybook-ro și site-ul oficial", () => {
    expect(page.slug).toBe("propertybook-ro");
    expect(page.name).toBe("PropertyBook.ro");
    expect(page.title).toBe("Integrare PropertyBook.ro cu CRM imobiliar | Habitoo");
    expect(page.website?.href).toBe("https://propertybook.ro");
    expect(page.description.length).toBeGreaterThanOrEqual(140);
    expect(page.description.length).toBeLessThanOrEqual(160);
    expect(page.faq.length).toBeGreaterThanOrEqual(3);
    expect(page.faq.length).toBeLessThanOrEqual(5);
    expect(wordCount(integrationPageText(page))).toBeGreaterThanOrEqual(400);
    expect(integrationJsonLd(page).map((n) => n["@type"])).toEqual(["WebPage", "BreadcrumbList", "FAQPage"]);
  });

  it("nu conține prețuri, tarife, perioade de probă sau termeni tehnici", () => {
    expect(text).not.toMatch(/€|\b(lei|ron|eur|euro)\b|gratuit|tarif|pre[țt]ul portalului|abonament|perioad[ăa] de prob[ăa]|\btrial\b/i);
    expect(text).not.toMatch(/\d\s*(lei|ron|eur|euro|€|\$|%)/i);
    expect(text).not.toMatch(/\b(API|endpoint|OAuth|JSON|XML|feed)\b/i);
  });

  it("descrie activarea cu aprobare, lead-urile la agent, două anunțuri și contactele scoase din descriere", () => {
    expect(page.activationText).toContain("„Solicită activarea”");
    expect(page.activationText).toContain("Setări → Portaluri");
    expect(page.activationText).toContain("abia după activarea făcută de echipa Habitoo");
    expect(text).toContain("ca lead-uri, la agentul anunțului");
    expect(text).toContain("două anunțuri separate");
    expect(text).toMatch(/telefon și adresele de email scrise în descriere nu se trimit/);
    expect(integrationFeatures(page).leads).toBe(true);
    expect(integrationFeatures(page).withdraw).toBe(true);
  });

  it("aliasul /integrari/propertybook duce la pagina canonică", () => {
    expect(integrationPageAliasTarget("propertybook")).toBe("propertybook-ro");
    expect(integrationPageAliasTarget("propertybook-ro")).toBeNull();
  });

  it("intră în numărul public de portaluri doar când e afișat public, din aceeași sursă peste tot", () => {
    const before = publicPortalCount([]);
    expect(publicPortalCount([hidden])).toBe(before);
    expect(publicPortalCount([pb])).toBe(before + 1);
    expect(withPublicPortalCount("publici pe 5 portaluri", [pb])).toBe(`publici pe ${portalsLabel(before + 1)}`);
  });

  it("apare în sitemap și în llms.txt doar când e afișat public", () => {
    const shown = dynamicIntegrationPages([pb]);
    expect(shown.map((p) => p.slug)).toEqual(["propertybook-ro"]);
    expect(dynamicIntegrationPages([hidden])).toEqual([]);
    expect(buildStaticSitemapXml(false, [], new Date(), [], shown)).toContain("/integrari/propertybook-ro</loc>");
    expect(buildStaticSitemapXml(false, [], new Date(), [], [])).not.toContain("/integrari/propertybook");
    expect(buildLlmsTxt([], new Date(), false, null, shown)).toContain("/integrari/propertybook-ro)");
  });
});
