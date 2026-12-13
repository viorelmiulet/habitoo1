import { describe, expect, it } from "vitest";
import { dynamicPortalDefinition, type DynamicFeedPortal } from "@/lib/dynamic-feed-portals";
import { buildDynamicIntegrationPage, INTEGRATION_PAGES, integrationRelatedLinks } from "../integration-pages";

const portal = (slug: string, extra: Partial<DynamicFeedPortal> = {}) => dynamicPortalDefinition({
  slug, display_name: slug, key_prefix: "hbxx_", website: "https://example.com",
  logo_path: null, xml_enabled: false, active: true, show_public: true, integration_mode: "feed", ...extra,
});
const publicPortals = ["cauta-ro", "propertybook-ro", "propri-ro", "vand-ro"].map((slug) => portal(slug));

describe("Vezi și — portaluri publice din SuperAdmin", () => {
  it("fiecare portal public, inclusiv PropertyBook.ro, apare pe cel puțin trei pagini statice", () => {
    for (const def of publicPortals) {
      const pages = INTEGRATION_PAGES.filter((page) => integrationRelatedLinks(page, publicPortals).some((link) => link.slug === def.id));
      expect(pages.length, def.id).toBeGreaterThanOrEqual(3);
    }
    for (const page of INTEGRATION_PAGES) {
      const links = integrationRelatedLinks(page, publicPortals);
      expect(links.slice(0, 3)).toEqual(page.related);
      expect(links).toHaveLength(4);
    }
  });

  it("PropertyBook.ro ascuns sau inactiv nu apare în legături", () => {
    for (const extra of [{ show_public: false }, { active: false }]) {
      const defs = [...publicPortals.filter((def) => def.id !== "propertybook-ro"), portal("propertybook-ro", extra)];
      for (const page of INTEGRATION_PAGES) {
        expect(integrationRelatedLinks(page, defs).map((link) => link.slug)).not.toContain("propertybook-ro");
      }
    }
  });

  it("fără portaluri dinamice publice păstrează exact cele trei legături", () => {
    for (const defs of [[], [portal("propertybook-ro", { show_public: false })]]) {
      for (const page of INTEGRATION_PAGES) {
        expect(integrationRelatedLinks(page, defs)).toEqual(page.related);
        expect(integrationRelatedLinks(page, defs)).toHaveLength(3);
      }
    }
  });

  it("nu trimite către pagina însăși și nu repetă legături, nici cu intrări suprapuse", () => {
    for (const page of INTEGRATION_PAGES) {
      const defs = [...publicPortals, portal(page.slug), ...page.related.map((link) => portal(link.slug))];
      const slugs = integrationRelatedLinks(page, defs).map((link) => link.slug);
      expect(slugs).not.toContain(page.slug);
      expect(new Set(slugs).size).toBe(slugs.length);
    }
  });

  it("paginile dinamice păstrează Vezi și actual", () => {
    for (const def of publicPortals) {
      const page = buildDynamicIntegrationPage(def);
      expect(integrationRelatedLinks(page, publicPortals)).toEqual(page.related);
    }
  });
});