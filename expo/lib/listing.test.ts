import { describe, expect, test } from "bun:test";

import { cleanFields, emptyFields, extraChecks, fieldProblems, floorNeedsNumber, parseNumber, type Portal, portalActiveLine, portalAnnouncement, portalChecks, portalGrid, portalInitials, portalLock, portalLogos, portalPending, portalPendingLine, portalSlots, portalStateLabel, portalStateView, portalTicked, portalToggle, type PropertyPortals, type PublishingExtra, publishingExtras, publishSummary, sendSize, statusWithdraws } from "./listing";

/** A portal as a server from before PT2 sends it: no lock, no state words, no slots. */
const portal = (over: Partial<Portal>): Portal => ({ id: "storia", name: "Storia", logos: [], selected: false, state: "not_selected", configured: true, error: null, warning: null, publicUrl: null, missing: [], scheduled: false, ...over }) as Portal;
/** A portal as the current server sends it. */
const served = (over: Partial<Portal>): Portal => portal({ stateLabel: "Nepublicat", stateTone: "inactive", lock: null, slots: null, ...over });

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

  test("BF2: un portal acceptat cu mesaj este o notă, nu un refuz", () => {
    const summary = publishSummary([
      { portalId: "a", name: "A", queued: true, message: "A: se retrage imediat ce se termină publicarea în curs." },
      { portalId: "b", name: "B", queued: false, message: "B nu este activat pentru agenția ta." },
    ]);
    expect(summary.message).toBe("Un portal primește anunțul în fundal");
    expect(summary.notes).toEqual(["A: se retrage imediat ce se termină publicarea în curs."]);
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

describe("PT2 — bifa respectă regulile de pe site", () => {
  test("bifa blocată de server nu se schimbă în niciun sens și își arată motivul", () => {
    const noSlots = served({ id: "homezz", name: "HomeZZ", lock: "Nu mai ai locuri libere de publicare pe acest portal.", slots: "2 din 2 sloturi" });
    const busy = served({ id: "zup", selected: true, lock: "Portalul are o operațiune în curs. Încearcă din nou după ce se termină." });
    for (const locked of [noSlots, busy, served({ lock: "Agentul responsabil nu are telefon." }), served({ scheduled: true, lock: "Publicarea e programată pe site." }), served({ missing: ["Etaj"], lock: "Lipsesc: Etaj." })]) {
      expect(portalLock(locked)).toBe(locked.lock);
      expect(portalToggle(locked, {})).toBeNull();
    }
    expect(portalSlots(noSlots)).toBe("2 din 2 sloturi");
    expect(portalAnnouncement(noSlots, false)).toBe("HomeZZ, Nepublicat, nebifat, 2 din 2 sloturi, Nu mai ai locuri libere de publicare pe acest portal.");
    // Un portal ocupat rămâne cu bifa salvată, orice ar fi fost apăsat înainte.
    expect(portalTicked(busy, { zup: false })).toBe(true);
    expect(portalChecks([busy], { zup: false })).toEqual([{ portalId: "zup", enabled: true }]);
  });

  test("serverul decide: un portal publicat cu câmpuri lipsă se poate debifa", () => {
    const published = served({ selected: true, state: "published", stateLabel: "Publicat", stateTone: "published", missing: ["Etaj"], lock: null });
    expect(portalLock(published)).toBeNull();
    expect(portalToggle(published, {})).toEqual({ storia: false });
    // Regulile vechi ale aplicației nu mai contrazic serverul.
    expect(portalLock(served({ configured: false, lock: null }))).toBeNull();
  });

  test("starea și culoarea sunt cele de pe site; cu un server mai vechi rămân cele ale aplicației", () => {
    expect(portalStateView(served({ state: "syncing", stateLabel: "În moderare OLX", stateTone: "pending" }))).toEqual({ label: "În moderare OLX", tone: "waiting" });
    expect(portalStateView(served({ state: "withdrawn", stateLabel: "Expirat", stateTone: "inactive" }))).toEqual({ label: "Expirat", tone: "quiet" });
    expect(portalStateView(served({ state: "error", stateLabel: "Respins", stateTone: "error" }))).toEqual({ label: "Respins", tone: "bad" });
    expect(portalStateView(portal({ state: "published" }))).toEqual({ label: "Publicat", tone: "good" });
    expect(portalStateView(served({ state: "published", stateLabel: "Publicat", stateTone: "__unknown__" }))).toEqual({ label: "Publicat", tone: "good" });
    expect(portalSlots(portal({}))).toBeNull();
  });

  test("numărul de portaluri active și numărul modificărilor de aplicat", () => {
    const portals = [
      served({ id: "a", selected: true, state: "published", stateLabel: "Publicat", stateTone: "published" }),
      served({ id: "b" }),
      served({ id: "c", selected: true, state: "syncing", stateLabel: "Se sincronizează", stateTone: "pending" }),
      served({ id: "d", scheduled: true, lock: "Publicarea e programată pe site." }),
    ];
    expect(portalActiveLine(portals)).toBe("Publicat pe 1 din 4 portaluri");
    expect(portalActiveLine([...portals, served({ id: "e", state: "in_feed", stateLabel: "Publicat", stateTone: "published" })])).toBe("Publicat pe 2 din 5 portaluri");
    // Ca pe site: fiecare portal bifat se retrimite, plus fiecare bifă schimbată.
    expect(portalPending(portals, {})).toBe(2);
    expect(portalPending(portals, { b: true })).toBe(3);
    expect(portalPending(portals, { a: false })).toBe(2);
    expect(portalPending([served({ id: "b" })], {})).toBe(0);
    expect(portalPendingLine(0)).toBeNull();
    expect(portalPendingLine(1)).toBe("1 modificare de aplicat");
    expect(portalPendingLine(3)).toBe("3 modificări de aplicat");
    expect(portalPendingLine(21)).toBe("21 de modificări de aplicat");
  });

  test("bifele trimise la „Publică” sunt aceleași ca înainte când nimic nu e blocat", () => {
    const portals = [served({ id: "a", selected: true }), served({ id: "b" }), served({ id: "c", scheduled: true, lock: "Publicarea e programată pe site." })];
    expect(portalChecks(portals, portalToggle(portals[1] as Portal, {}) ?? {})).toEqual([
      { portalId: "a", enabled: true },
      { portalId: "b", enabled: true },
    ]);
  });
});

describe("PT3 — Catalog Facebook, site-ul agenției și Colaborare Habitoo", () => {
  const extra = (over: Partial<PublishingExtra>): PublishingExtra => ({ ...served({ id: "facebook_catalog", name: "Catalog Facebook", stateLabel: "Dezactivat" }), initials: "FB", note: "Nu intră în Catalogul Facebook.", ...over });
  const cards = [
    extra({}),
    extra({ id: "agency_site", name: "Site-ul agenției — Casa Nova", selected: true, state: "published", stateLabel: "Publicat pe site", stateTone: "published", initials: "WEB", note: null }),
    extra({ id: "habitoo_collaboration", name: "Colaborare Habitoo", selected: true, state: "published", stateLabel: "Activ", stateTone: "published", initials: null, note: null }),
  ];

  test("cu un server mai vechi cardurile lipsesc, fără eroare", () => {
    expect(publishingExtras({ portals: [], blocked: null, missing: null } as unknown as PropertyPortals)).toEqual([]);
    expect(publishingExtras(null)).toEqual([]);
    expect(publishingExtras({ extras: cards, portals: [], blocked: null, missing: null })).toHaveLength(3);
  });

  test("se trimit doar bifele schimbate; un card neatins sau blocat nu pleacă", () => {
    expect(extraChecks(cards, {})).toEqual([]);
    expect(extraChecks(cards, { facebook_catalog: true, agency_site: true })).toEqual([{ id: "facebook_catalog", enabled: true }]);
    expect(extraChecks(cards, { habitoo_collaboration: false })).toEqual([{ id: "habitoo_collaboration", enabled: false }]);
    const locked = extra({ lock: "Doar managerul agenției poate adăuga anunțuri în Catalog Facebook." });
    expect(portalToggle(locked, {})).toBeNull();
    expect(extraChecks([locked], { facebook_catalog: true })).toEqual([]);
    const noCommission = extra({ id: "habitoo_collaboration", name: "Colaborare Habitoo", lock: "Lipsește comisionul oferit pentru colaborare. Se completează pe site." });
    expect(portalAnnouncement(noCommission, false)).toBe("Colaborare Habitoo, Dezactivat, nebifat, Lipsește comisionul oferit pentru colaborare. Se completează pe site.");
    // Bifele portalurilor rămân cele de dinainte.
    expect(portalChecks([served({ id: "a", selected: true })], { facebook_catalog: true })).toEqual([{ portalId: "a", enabled: true }]);
  });

  test("cardurile intră în numărul de sus și în modificările de aplicat", () => {
    const portals = [served({ id: "a", selected: true, state: "published", stateLabel: "Publicat", stateTone: "published" }), served({ id: "b" })];
    expect(portalActiveLine(portals, cards)).toBe("Publicat pe 3 din 5 portaluri");
    expect(portalPending(portals, {}, cards)).toBe(1);
    expect(portalPending(portals, { facebook_catalog: true, habitoo_collaboration: false }, cards)).toBe(3);
  });

  test("mesajul spune ce nu s-a salvat, iar portalurile trimise rămân anunțate", () => {
    const summary = publishSummary(
      [{ portalId: "a", name: "A", queued: true, message: null }],
      [
        { id: "agency_site", name: "Site-ul agenției — Casa Nova", saved: false, message: "Site-ul agenției — Casa Nova: Site-ul agenției nu este activ." },
        { id: "facebook_catalog", name: "Catalog Facebook", saved: true, message: "Catalog Facebook: activat" },
      ],
    );
    expect(summary.message).toBe("Un portal primește anunțul în fundal; o modificare salvată");
    expect(summary.refused).toEqual(["Site-ul agenției — Casa Nova: Site-ul agenției nu este activ."]);
    expect(publishSummary([], [{ id: "facebook_catalog", name: "Catalog Facebook", saved: true, message: "Catalog Facebook: activat" }]).message).toBe("O modificare salvată");
    expect(publishSummary([], [{ id: "facebook_catalog", name: "Catalog Facebook", saved: false, message: "Catalog Facebook: salvarea a eșuat." }]).message).toBe("Nimic nu a fost salvat");
    expect(publishSummary([]).message).toBe("Nimic de trimis");
  });
});
