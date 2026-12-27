import { describe, expect, it } from "vitest";

import { publicPortalLogoSrc } from "@/components/app/PortalLogo";
import { PropertyPortal } from "@/lib/api-schemas/mobile";
import { readFileSync } from "node:fs";

import { mobilePortalLock, mobilePortalLogos, mobilePortalRefusal, mobilePortalRows, mobilePortalRules, sortPublishingPortals } from "@/lib/mobile-portals";
import type { PropertyPortalCell } from "@/lib/portals.functions";
import { portalCardState, portalTickLock } from "@/lib/portals/portal-tick";
import { PORTALS, portalLogoIds } from "@/lib/portals/registry";
import { sortPromotionPortals } from "@/lib/promotion-portal-order";

const ORIGIN = "https://exemplu.test/";
const cell = (portalId: string, over: Partial<PropertyPortalCell> = {}): PropertyPortalCell => ({
  portalId,
  portalName: portalId.toUpperCase(),
  logo: "",
  availability: "available",
  selected: false,
  configured: true,
  listingStatus: "none",
  state: "not_selected",
  pushSupported: true,
  lastSyncAt: null,
  lastError: null,
  mediaWarning: null,
  externalId: null,
  publicUrl: null,
  publicWarning: null,
  offerLinks: [],
  olxLinks: [],
  promotionFlag: false,
  promoted: false,
  missingRequirements: [],
  unconfirmedUpdate: false,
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
    const rows = mobilePortalRows([cell("imobiliare_ro"), cell("storia"), cell("zup", { selected: true }), cell("vdi")], mobilePortalRules(), ORIGIN);
    expect(rows.map((row) => row.id)).toEqual(webOrder(["imobiliare_ro", "storia", "zup", "vdi"]));
  });

  it("rândurile trec de schema răspunsului; portalurile indisponibile lipsesc", () => {
    const rows = mobilePortalRows([cell("storia", { selected: true, state: "published" }), cell("romimo", { availability: "coming_soon" }), cell("zup")], mobilePortalRules({ scheduled: new Set(["zup"]) }), ORIGIN);
    expect(rows.map((row) => row.id)).toEqual(["storia", "zup"]);
    expect(rows[1]?.scheduled).toBe(true);
    for (const row of rows) expect(PropertyPortal.parse(row).logos).toEqual(row.logos);
    expect(rows[0]?.logos).toHaveLength(2);
  });
});

describe("PT2 — bifa portalului pe telefon respectă regulile de pe site", () => {
  const full = { allocated: 2, used: 2, remaining: 0, agencyExhausted: false };
  const row = (c: PropertyPortalCell, rules = mobilePortalRules()) => mobilePortalRows([c], rules, ORIGIN)[0];

  it("fără locuri libere: bifa blocată, cu motivul și cu „X din Y sloturi”", () => {
    const rules = mobilePortalRules({ slots: new Map([["homezz", full]]) });
    const blocked = row(cell("homezz"), rules);
    expect(blocked?.lock).toBe("Nu mai ai locuri libere de publicare pe acest portal.");
    expect(blocked?.slots).toBe("2 din 2 sloturi");
    const agency = row(cell("homezz"), mobilePortalRules({ slots: new Map([["homezz", { allocated: 5, used: 1, remaining: 4, agencyExhausted: true }]]) }));
    expect(agency?.lock).toBe("Agenția nu mai are locuri libere.");
    expect(agency?.slots).toBe("1 din 5 sloturi — agenția nu mai are locuri libere.");
    // Ca pe site: locurile nu blochează Imobiliare.ro și nici debifarea unui portal deja bifat.
    expect(row(cell("imobiliare_ro"), mobilePortalRules({ slots: new Map([["imobiliare_ro", full]]) }))?.lock).toBeNull();
    expect(row(cell("homezz", { selected: true, state: "published" }), rules)?.lock).toBeNull();
    expect(row(cell("homezz"))?.slots).toBeNull();
  });

  it("operațiune în curs: bifa blocată în ambele sensuri", () => {
    const rules = mobilePortalRules({ busy: new Set(["storia"]) });
    expect(row(cell("storia"), rules)?.lock).toContain("operațiune în curs");
    expect(row(cell("storia", { selected: true, state: "syncing" }), rules)?.lock).toContain("operațiune în curs");
    expect(row(cell("zup"), rules)?.lock).toBeNull();
  });

  it("contact lipsă: nu se bifează nimic nou, dar portalul bifat se poate debifa", () => {
    const rules = mobilePortalRules({ contactBlock: "Agentul responsabil nu are telefon." });
    expect(row(cell("storia"), rules)?.lock).toBe("Agentul responsabil nu are telefon.");
    expect(row(cell("storia", { selected: true, state: "published" }), rules)?.lock).toBeNull();
  });

  it("publicare programată și câmpuri lipsă: bifa blocată, cu motiv", () => {
    expect(row(cell("zup", { selected: true }), mobilePortalRules({ scheduled: new Set(["zup"]) }))?.lock).toBe("Publicarea e programată pe site.");
    expect(row(cell("zup", { missingRequirements: ["Etaj", "Descriere"] }))?.lock).toBe("Lipsesc: Etaj, Descriere.");
    expect(row(cell("zup", { configured: false, state: "not_configured" }))?.lock).toContain("nu este conectat");
    expect(row(cell("zup"), mobilePortalRules({ canManage: false }))?.lock).toBe("Nu poți schimba portalurile acestui anunț.");
  });

  it("debifarea unui portal publicat rămâne posibilă când lipsesc câmpuri", () => {
    const published = cell("storia", { selected: true, state: "published", missingRequirements: ["Etaj"] });
    expect(row(published)?.lock).toBeNull();
    expect(mobilePortalRefusal([published], [{ portalId: "storia", enabled: false }], mobilePortalRules())).toBeNull();
  });

  it("aceeași celulă dă aceeași stare pe site și în aplicație, inclusiv textele speciale", () => {
    const cells = [
      cell("olx_direct", { selected: true, state: "syncing" }),
      cell("zonata", { selected: true, state: "syncing" }),
      cell("zonata", { selected: true, state: "needs_packet" }),
      cell("zonata", { selected: true, state: "error", lastError: "x" }),
      cell("storia", { storiaExpiredDeselected: true, state: "withdrawn" }),
      cell("vrexa", { selected: true, state: "published", vrexaInactive: true }),
      cell("imobiliare_ro", { selected: true, state: "published", imobiliareConfirmedMode: "imoradar_only" }),
      cell("clickimob", { selected: true, state: "in_feed", feedNotPicked: { lastAt: null } }),
      cell("homezz", { state: "error", lastError: "refuz vechi" }),
      cell("homezz", { selected: true, state: "published" }),
      cell("homezz", { selected: true, state: "expired" }),
    ];
    for (const c of cells) {
      // Ce desenează cardul de pe site pentru aceeași celulă, cu bifa salvată.
      const web = portalCardState({ cell: c, value: c.selected, busy: false, latestFailed: false }).stateView;
      const phone = row(c);
      expect({ label: phone?.stateLabel, pill: phone?.stateTone }, `${c.portalId} ${c.state}`).toEqual(web);
      expect(PropertyPortal.parse(phone)).toBeTruthy();
    }
    const labels = cells.map((c) => row(c)?.stateLabel);
    expect(labels.slice(0, 5)).toEqual(["În moderare OLX", "În verificare", "Necesită pachet ZonaTa", "Respins", "Expirat"]);
    expect(labels[6]).toBe("Trimis pe imoradar24");
    // Portal debifat cu refuz vechi: doar starea, fără eroare, ca pe site.
    expect(row(cells[8] as PropertyPortalCell)).toMatchObject({ stateLabel: "Nepublicat", stateTone: "inactive", error: null });
    // Cardul de pe site citește starea și bifa din același loc.
    const card = readFileSync("src/components/app/PropertyPortalsCard.tsx", "utf8");
    expect(card).toContain("portalCardState({");
    expect(card).toContain("portalTickLock({");
    expect(card).not.toContain("const STATE_VIEW");
  });

  it("bifa de pe telefon și cea de pe site sunt blocate de aceeași regulă", () => {
    const c = cell("homezz", { missingRequirements: ["Etaj"] });
    const web = portalTickLock({ portalId: c.portalId, availability: c.availability, configured: c.configured, selected: false, value: false, editing: true, canManage: true, slot: undefined, busy: false, missing: 1, scheduled: false, contactBlocked: false });
    expect(mobilePortalLock(c, mobilePortalRules())).toBe(web);
    expect(web).toBe("missing");
    // Pe site, în afara editării, bifa rămâne blocată.
    expect(portalTickLock({ portalId: "homezz", availability: "available", configured: true, selected: false, value: false, editing: false, canManage: true, slot: undefined, busy: false, missing: 0, scheduled: false, contactBlocked: false })).toBe("read_only");
  });

  it("o bifă nepermisă trimisă direct la server este refuzată, cu numele portalului", () => {
    const cells = [cell("storia", { portalName: "Storia", missingRequirements: ["Etaj"] }), cell("zup", { portalName: "ZUP", selected: true, state: "published" }), cell("homezz", { portalName: "HomeZZ" })];
    const rules = mobilePortalRules({ busy: new Set(["zup"]), slots: new Map([["homezz", full]]) });
    expect(mobilePortalRefusal(cells, [{ portalId: "storia", enabled: true }], rules)).toBe("Storia: Lipsesc: Etaj.");
    expect(mobilePortalRefusal(cells, [{ portalId: "zup", enabled: false }], rules)).toContain("ZUP: Portalul are o operațiune în curs");
    expect(mobilePortalRefusal(cells, [{ portalId: "homezz", enabled: true }], rules)).toBe("HomeZZ: Nu mai ai locuri libere de publicare pe acest portal.");
    // Bifele neschimbate (aplicația le trimite pe toate) nu sunt judecate.
    expect(mobilePortalRefusal(cells, [{ portalId: "storia", enabled: false }, { portalId: "zup", enabled: true }, { portalId: "homezz", enabled: false }], rules)).toBeNull();
    expect(mobilePortalRefusal(cells, [{ portalId: "homezz", enabled: true }], mobilePortalRules())).toBeNull();
    // Verificarea stă în operația de publicare, înaintea cozii.
    const route = readFileSync("src/routes/api/public/mobile/properties.$id.portals.ts", "utf8");
    expect(route.indexOf("mobilePortalRefusal(")).toBeGreaterThan(route.indexOf('name: "publishMobileProperty"'));
    expect(route.indexOf("if (refused) throw apiError(400, refused);")).toBeLessThan(route.indexOf("enqueuePublishJobsForOrg({"));
    expect(route.indexOf("if (refused) throw apiError(400, refused);")).toBeLessThan(route.indexOf("publishPropertyCheckedCore("));
  });
});
