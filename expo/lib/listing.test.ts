import { describe, expect, test } from "bun:test";

import { cleanFields, emptyFields, fieldProblems, floorNeedsNumber, parseNumber, type Portal, portalAnnouncement, portalChecks, portalGrid, portalInitials, portalLock, portalLogos, portalStateLabel, portalToggle, publishSummary, sendSize, statusWithdraws } from "./listing";

const portal = (over: Partial<Portal>): Portal => ({ id: "storia", name: "Storia", logos: [], selected: false, state: "not_selected", configured: true, error: null, warning: null, publicUrl: null, missing: [], scheduled: false, ...over });

describe("formularul proprietății", () => {
  test("numerele se citesc așa cum le scrie agentul", () => {
    expect(parseNumber("85 000")).toBe(85000);
    expect(parseNumber("85.000")).toBe(85000);
    expect(parseNumber("1.250.000 €")).toBe(1250000);
    expect(parseNumber("72,5 mp")).toBe(72.5);
    expect(parseNumber("72.5")).toBe(72.5);
    expect(parseNumber("mp")).toBeNull();
  });

  test("fără titlu și fără tranzacție nu se salvează", () => {
    const problems = fieldProblems({ ...emptyFields(), forSale: false });
    expect(problems.title).toBeDefined();
    expect(problems.transaction).toBe("Alege tipul tranzacției: de vânzare, de închiriere sau ambele.");
  });

  test("la teren sunt obligatorii tipul, frontul stradal și amenajarea străzii", () => {
    const land = { ...emptyFields(), title: "Teren Corbeanca", propertyType: "land" as const };
    expect(fieldProblems(land)).toEqual({ landType: "Alege tipul terenului.", streetFrontage: "Completează frontul stradal, în metri.", streetSurface: "Alege amenajarea străzii." });
    expect(fieldProblems({ ...land, landType: "Construibil", streetFrontage: 0, streetSurface: "Asfaltate" })).toEqual({});
    expect(fieldProblems({ ...emptyFields(), title: "Apartament" })).toEqual({});
  });

  test("etajele fără număr fix cer numărul", () => {
    expect(floorNeedsNumber("Ultimul etaj")).toBe(true);
    expect(floorNeedsNumber("Etaj 3")).toBe(false);
    expect(fieldProblems({ ...emptyFields(), title: "A", floorLabel: "Mansardă" }).floor).toBeDefined();
  });

  test("prețul tranzacției nebifate nu se trimite", () => {
    const sent = cleanFields({ ...emptyFields(), title: "  Apartament  ", forRent: false, rentPrice: 500, salePrice: 90000 });
    expect(sent.title).toBe("Apartament");
    expect(sent.rentPrice).toBeNull();
    expect(sent.salePrice).toBe(90000);
  });
});

describe("publicarea pe portaluri", () => {
  test("un portal neconectat sau cu câmpuri lipsă nu se poate bifa, dar unul bifat se poate debifa", () => {
    expect(portalLock(portal({ configured: false }))).toContain("nu este conectat");
    expect(portalLock(portal({ missing: ["Etaj", "Descriere"] }))).toBe("Lipsesc: Etaj, Descriere.");
    expect(portalLock(portal({ selected: true, missing: ["Etaj"] }))).toBeNull();
    expect(portalLock(portal({}))).toBeNull();
    expect(portalLock(portal({ selected: true, scheduled: true }))).toBe("Publicarea e programată pe site.");
  });

  test("se trimit bifele schimbate peste cele salvate, fără portalurile programate", () => {
    const portals = [portal({ id: "a", selected: true }), portal({ id: "b" }), portal({ id: "c", scheduled: true })];
    expect(portalChecks(portals, { b: true })).toEqual([
      { portalId: "a", enabled: true },
      { portalId: "b", enabled: true },
    ]);
    expect(portalChecks(portals, { a: false })).toEqual([
      { portalId: "a", enabled: false },
      { portalId: "b", enabled: false },
    ]);
  });

  test("stările au aceleași nume ca pe site, iar una necunoscută are un nume neutru", () => {
    expect(portalStateLabel("in_feed")).toBe("Publicat");
    expect(portalStateLabel("error")).toBe("Refuzat");
    expect(portalStateLabel("__unknown__")).toBe("Altă stare");
  });

  test("rezumatul spune câte portaluri primesc anunțul și ce a fost refuzat", () => {
    const summary = publishSummary([
      { portalId: "a", name: "A", queued: true, message: null },
      { portalId: "b", name: "B", queued: false, message: "B nu este activat pentru agenția ta." },
    ]);
    expect(summary.message).toBe("Un portal primește anunțul în fundal");
    expect(summary.refused).toEqual(["B nu este activat pentru agenția ta."]);
  });

  test("doar „Vândut” și „Închiriat” retrag anunțul de pe portaluri", () => {
    expect(statusWithdraws("sold")).toBe(true);
    expect(statusWithdraws("rented")).toBe(true);
    expect(statusWithdraws("reserved")).toBe(false);
  });
});

describe("pozele", () => {
  test("latura lungă se reduce la 1920, fără mărire", () => {
    expect(sendSize(4000, 3000)).toEqual({ width: 1920, height: 1440 });
    expect(sendSize(3000, 4000)).toEqual({ width: 1440, height: 1920 });
    expect(sendSize(1200, 800)).toEqual({ width: 1200, height: 800 });
  });
});

describe("PT1 — grila de portaluri", () => {
  test("apăsarea pe card schimbă bifa, în ambele sensuri", () => {
    const storia = portal({ id: "storia" });
    expect(portalToggle(storia, {})).toEqual({ storia: true });
    expect(portalToggle(storia, { storia: true })).toEqual({ storia: false });
    expect(portalToggle(portal({ id: "zup", selected: true }), { storia: true })).toEqual({ storia: true, zup: false });
  });

  test("portalul neconectat sau cu câmpuri lipsă nu se bifează; cel deja bifat se poate debifa", () => {
    expect(portalToggle(portal({ configured: false }), {})).toBeNull();
    expect(portalToggle(portal({ missing: ["Etaj"] }), {})).toBeNull();
    expect(portalToggle(portal({ scheduled: true }), {})).toBeNull();
    expect(portalToggle(portal({ id: "a", selected: true, configured: false }), {})).toEqual({ a: false });
  });

  test("răspuns fără logo-uri (server mai vechi): apar inițialele, fără eroare", () => {
    const old = { ...portal({ name: "ClickImob" }) } as Record<string, unknown>;
    delete old["logos"];
    expect(portalLogos(old as Portal)).toEqual([]);
    expect(portalLogos(portal({ logos: [] }))).toEqual([]);
    expect(portalLogos({ ...portal({}), logos: [null, "", " ", "https://exemplu.test/a.png"] } as unknown as Portal)).toEqual(["https://exemplu.test/a.png"]);
    expect(portalInitials("ClickImob")).toBe("CL");
    expect(portalInitials(" imobiliare.ro ")).toBe("IM");
    expect(portalInitials("")).toBe("");
  });

  test("perechea Storia + OLX își păstrează ambele logo-uri, în ordine", () => {
    expect(portalLogos(portal({ logos: ["https://exemplu.test/storia.png", "https://exemplu.test/olx.png"] }))).toEqual(["https://exemplu.test/storia.png", "https://exemplu.test/olx.png"]);
  });

  test("bifele trimise la „Publică” sunt aceleași ca înainte, cu sau fără logo-uri", () => {
    const portals = [portal({ id: "a", selected: true, logos: ["https://exemplu.test/a.png"] }), portal({ id: "b" }), portal({ id: "c", scheduled: true })];
    const changed = portalToggle(portals[1] as Portal, {}) ?? {};
    expect(portalChecks(portals, changed)).toEqual([
      { portalId: "a", enabled: true },
      { portalId: "b", enabled: true },
    ]);
    const bare = portals.map((p) => { const copy = { ...p } as Record<string, unknown>; delete copy["logos"]; return copy as Portal; });
    expect(portalChecks(bare, changed)).toEqual(portalChecks(portals, changed));
    expect(portalChecks(portals, {})).toEqual([
      { portalId: "a", enabled: true },
      { portalId: "b", enabled: false },
    ]);
  });

  test("cititorul de ecran aude numele, starea, bifa și motivul blocării", () => {
    expect(portalAnnouncement(portal({ state: "published", selected: true }), true)).toBe("Storia, Publicat, bifat");
    expect(portalAnnouncement(portal({}), false)).toBe("Storia, Nepublicat, nebifat");
    expect(portalAnnouncement(portal({ configured: false, state: "not_configured" }), false)).toContain("nebifat, Portalul nu este conectat");
  });

  test("două coloane pe telefon, mai multe pe tabletă, una când textul mărit nu mai încape", () => {
    expect(portalGrid(390, 1).columns).toBe(2);
    expect(portalGrid(320, 1).columns).toBe(2);
    expect(portalGrid(430, 1.2).columns).toBe(2);
    expect(portalGrid(390, 1.5).columns).toBe(1);
    expect(portalGrid(320, 1.3).columns).toBe(1);
    expect(portalGrid(820, 1).columns).toBe(4);
    expect(portalGrid(1366, 1).columns).toBe(4);
    expect(portalGrid(1366, 1).content).toBe(960);
    expect(portalGrid(500, 1).columns).toBe(3);
    const grid = portalGrid(390, 1);
    expect(grid.card * grid.columns + grid.gap * (grid.columns - 1)).toBeLessThanOrEqual(390 - grid.margin * 2);
    expect(portalGrid(390, 1.5).card).toBe(350);
  });
});
