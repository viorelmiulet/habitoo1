import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { INTEGRATION_OVERVIEW, integrationBadges, integrationItemListJsonLd } from "./integration-overview";
import { INTEGRATION_PAGES, integrationFeatures, integrationPageBySlug } from "./integration-pages";
import { getPortalDefinition, type PortalDefinition } from "./registry";
import { buildStaticSitemapXml } from "@/lib/blog-discovery";

describe("public integrations overview", () => {
  it("lists each integration and covered portal exactly once", () => {
    // Numărul vine din registru, nu dintr-o cifră scrisă de mână: o integrare per pagină de detaliu.
    expect(INTEGRATION_PAGES.length).toBeGreaterThan(0);
    expect(INTEGRATION_OVERVIEW).toHaveLength(INTEGRATION_PAGES.length);
    expect(new Set(INTEGRATION_OVERVIEW.map((p) => p.id)).size).toBe(INTEGRATION_OVERVIEW.length);
    const ids = INTEGRATION_OVERVIEW.flatMap((p) => p.logoIds);
    expect(new Set(ids).size).toBe(ids.length);
    expect(INTEGRATION_OVERVIEW.find((p) => p.id === "storia")?.logoIds).toEqual(["storia", "olx"]);
    expect(INTEGRATION_OVERVIEW.find((p) => p.id === "romimo")?.logoIds).toEqual(["romimo", "publi24"]);
    expect(INTEGRATION_OVERVIEW.find((p) => p.id === "olx_direct")?.slug).toBe("olx");
  });
  it("every card resolves to an existing detail page", () => {
    for (const item of INTEGRATION_OVERVIEW) expect(integrationPageBySlug(item.slug)?.portalId).toBe(item.id);
    expect(new Set(INTEGRATION_OVERVIEW.map((p) => p.slug)).size).toBe(INTEGRATION_PAGES.length);
  });
  it("Imobli uses automatic intake and withdrawal, not direct publishing", () => {
    const def = getPortalDefinition("imobli");
    if (!def) throw new Error("missing Imobli registry entry");
    expect(integrationBadges(def)).toEqual(["Preluare automată", "Retragere automată", "Activezi singur"]);
  });
  it("Imobli agency activation is self-service without credentials", () => {
    const def = getPortalDefinition("imobli");
    expect(def?.activation).toBe("self_service");
    expect(def?.authentication).toEqual(["none"]);
    expect(def?.configuration_schema.fields).toEqual([]);
  });
  it("Locuit uses automatic intake and withdrawal, not direct publishing", () => {
    const def = getPortalDefinition("locuit");
    if (!def) throw new Error("missing Locuit registry entry");
    expect(integrationBadges(def)).toEqual(["Preluare automată", "Retragere automată", "Activezi singur"]);
  });
  it("Locuit agency activation is self-service without credentials", () => {
    const def = getPortalDefinition("locuit");
    expect(def?.activation).toBe("self_service");
    expect(def?.authentication).toEqual(["none"]);
    expect(def?.configuration_schema.fields).toEqual([]);
  });
  it("only implemented lead integrations advertise lead intake", () => {
    expect(INTEGRATION_OVERVIEW.filter((p) => p.badges.includes("Lead-uri în CRM")).map((p) => p.id).sort()).toEqual(["homezz", "housera", "mvaimobiliare", "properstar", "storia", "vdi", "vrexa"]);
  });
  it("Housera card shows lead intake between withdrawal and self-activation", () => {
    const def = getPortalDefinition("housera");
    if (!def) throw new Error("missing Housera registry entry");
    expect(integrationBadges(def)).toEqual(["Publicare directă", "Retragere automată", "Lead-uri în CRM", "Activezi singur"]);
  });
  it("the feature table and the card badge agree on lead intake for every integration", () => {
    const mismatched = INTEGRATION_PAGES
      .filter((p) => integrationFeatures(p).leads !== integrationBadges(p.definition).includes("Lead-uri în CRM"))
      .map((p) => p.portalId);
    expect(mismatched).toEqual([]);
  });
  it("integrari.md lists the same four Housera badges in order", () => {
    const md = readFileSync("src/lib/marketing/content/integrari.md", "utf8");
    // SP5: fișierul urmează pagina — cardul este un titlu, o propoziție și lista de etichete.
    const start = md.indexOf("\n### Housera.ro\n");
    expect(start).toBeGreaterThanOrEqual(0);
    expect(md.indexOf("\n### Housera.ro\n", start + 1)).toBe(-1);
    const next = md.indexOf("\n### ", start + 1);
    const card = md.slice(start, next === -1 ? undefined : next);
    const badges = card.split("\n").filter((l) => l.startsWith("* ")).map((l) => l.slice(2));
    expect(badges).toEqual(["Publicare directă", "Retragere automată", "Lead-uri în CRM", "Activezi singur"]);
  });
  it("derives labels from changed capabilities rather than portal names", () => {
    const def = getPortalDefinition("storia");
    if (!def) throw new Error("missing Storia registry entry");
    const minimal: PortalDefinition = { ...def, capabilities: [], activation: "approval", receives_leads: false, withdraws_via_feed: false };
    expect(integrationBadges(minimal)).toEqual([]);
    expect(integrationBadges({ ...minimal, capabilities: ["publish_listing", "withdraw_listing"], receives_leads: true, activation: "self_service" })).toEqual(["Publicare directă", "Retragere automată", "Lead-uri în CRM", "Activezi singur"]);
    expect(integrationBadges({ ...minimal, capabilities: ["publish_listing", "feed_pull"] })).toEqual(["Preluare automată"]);
    expect(integrationBadges({ ...minimal, capabilities: ["feed_pull"], withdraws_via_feed: true })).toEqual(["Preluare automată", "Retragere automată"]);
  });
  it("feed portals are not presented as direct publication", () => {
    for (const id of ["clickimob", "imobli", "locuit", "imove", "homepitch", "properstar", "facebook_catalog"]) {
      const item = INTEGRATION_OVERVIEW.find((p) => p.id === id);
      expect(item?.badges).toContain("Preluare automată");
      expect(item?.badges).not.toContain("Publicare directă");
    }
  });
  it("groups Properstar and Catalog Facebook separately", () => {
    expect(INTEGRATION_OVERVIEW.filter((p) => p.section === "Portaluri internaționale").map((p) => p.id)).toEqual(["properstar"]);
    expect(INTEGRATION_OVERVIEW.filter((p) => p.section === "Reclame").map((p) => p.id)).toEqual(["facebook_catalog"]);
  });
  it("ItemList uses every existing detail URL once", () => {
    const list = integrationItemListJsonLd();
    expect(list.numberOfItems).toBe(INTEGRATION_OVERVIEW.length);
    expect(list.numberOfItems).toBe(INTEGRATION_PAGES.length);
    expect(list.itemListElement).toHaveLength(INTEGRATION_PAGES.length);
    expect(list.itemListElement.map((p) => p.url)).toEqual(INTEGRATION_OVERVIEW.map((p) => `https://www.habitoo.ro/integrari/${p.slug}`));
    expect(list.itemListElement.map((p) => p.position)).toEqual(Array.from({ length: INTEGRATION_PAGES.length }, (_, i) => i + 1));

  });
  it("sitemap dates only the updated overview", () => {
    expect(buildStaticSitemapXml()).toContain("<loc>https://www.habitoo.ro/integrari</loc>\n    <lastmod>2027-01-02</lastmod>"); // IN1: lista a primit Vrexa.ro și vind.ro
    // Paginile de integrare au data ultimei schimbări de text: corectura TX1 (2026-12-29) pentru cele atinse atunci,
    // TX3 (2026-12-30) pentru Imobiliare.ro și data comună SEO1 (2026-11-17) pentru cele neatinse.
    expect(buildStaticSitemapXml()).toContain("<loc>https://www.habitoo.ro/integrari/storia</loc>\n    <lastmod>2026-12-29</lastmod>");
    expect(buildStaticSitemapXml()).toContain("/integrari/imobiliare-ro</loc>\n    <lastmod>2027-01-02</lastmod>"); // IN1: activarea corectată
    expect(buildStaticSitemapXml()).toContain("/integrari/catalog-facebook</loc>\n    <lastmod>2026-11-17</lastmod>");
  });
});