import { describe, expect, it } from "vitest";

import { publicPortalLogoSrc } from "@/components/app/PortalLogo";
import { PropertyPortal } from "@/lib/api-schemas/mobile";
import { mobilePortalLogos, mobilePortalRows, sortPublishingPortals } from "@/lib/mobile-portals";
import { PORTALS, portalLogoIds } from "@/lib/portals/registry";
import { sortPromotionPortals } from "@/lib/promotion-portal-order";

const ORIGIN = "https://exemplu.test/";
const cell = (portalId: string, over: Record<string, unknown> = {}) => ({
  portalId,
  portalName: portalId.toUpperCase(),
  availability: "available",
  selected: false,
  state: "not_selected" as const,
  configured: true,
  lastError: null,
  mediaWarning: null,
  publicUrl: null,
  missingRequirements: [],
  ...over,
});

/** Calculul din fila Publicare de pe site (PropertyPortalsCard), scris ca acolo. */
function webOrder(ids: string[]): string[] {
  const indices = ids.map((_, index) => index);
  const imobiliare = ids.findIndex((id) => id === "imobiliare_ro");
  const vdi = ids.findIndex((id) => id === "vdi");
  if (imobiliare >= 0 && vdi >= 0) {
    indices[imobiliare] = vdi;
    indices[vdi] = imobiliare;
  }
  return sortPromotionPortals(indices, (index) => ids[index] as string).map((index) => ids[index] as string);
}

describe("PT1 — logo-urile portalurilor pentru aplicația de telefon", () => {
  it("fiecare portal care are logo pe site îl primește, cu adresă absolută", () => {
    let withLogo = 0;
    for (const portal of PORTALS) {
      const expected = portalLogoIds(portal.id).filter((id) => publicPortalLogoSrc(id));
      const logos = mobilePortalLogos(portal.id, ORIGIN);
      expect(logos.length, portal.id).toBe(expected.length);
      if (expected.length > 0) withLogo += 1;
      for (const url of logos) {
        expect(url, portal.id).toMatch(/^(https?:\/\/[^/]+\/.+|data:image\/)/);
        expect(url, portal.id).not.toContain("test//");
      }
    }
    expect(withLogo).toBeGreaterThan(20);
  });

  it("Storia și OLX trimit ambele logo-uri, în ordinea de pe site", () => {
    const logos = mobilePortalLogos("storia", ORIGIN);
    expect(logos).toHaveLength(2);
    expect(portalLogoIds("storia")).toEqual(["storia", "olx"]);
    expect(logos[0]).toContain("storia");
    expect(logos[1]).toContain("olx");
    expect(new Set(logos).size).toBe(2);
  });

  it("portal fără logo: listă goală, fără eroare", () => {
    expect(mobilePortalLogos("portal-inexistent", ORIGIN)).toEqual([]);
  });

  it("ordinea este identică cu cea de pe site, nu cu cele bifate primele", () => {
    const ids = ["imobiliare_ro", "storia", "vdi", "homezz", "clickimob"];
    expect(sortPublishingPortals(ids, (id) => id)).toEqual(webOrder(ids));
    expect(webOrder(ids)).toEqual(["vdi", "storia", "homezz", "clickimob", "imobiliare_ro"]);
    const noVdi = ["imobiliare_ro", "zup", "storia"];
    expect(sortPublishingPortals(noVdi, (id) => id)).toEqual(webOrder(noVdi));
    const rows = mobilePortalRows([cell("imobiliare_ro"), cell("storia"), cell("zup", { selected: true }), cell("vdi")], new Set(), ORIGIN);
    expect(rows.map((row) => row.id)).toEqual(webOrder(["imobiliare_ro", "storia", "zup", "vdi"]));
  });

  it("rândurile trec de schema răspunsului; portalurile indisponibile lipsesc", () => {
    const rows = mobilePortalRows([cell("storia", { selected: true, state: "published" }), cell("romimo", { availability: "coming_soon" }), cell("zup")], new Set(["zup"]), ORIGIN);
    expect(rows.map((row) => row.id)).toEqual(["storia", "zup"]);
    expect(rows[1]?.scheduled).toBe(true);
    for (const row of rows) expect(PropertyPortal.parse(row).logos).toEqual(row.logos);
    expect(rows[0]?.logos).toHaveLength(2);
  });
});
