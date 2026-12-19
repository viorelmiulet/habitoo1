import { describe, expect, test } from "bun:test";

import { cleanFields, emptyFields, fieldProblems, floorNeedsNumber, parseNumber, type Portal, portalChecks, portalLock, portalStateLabel, publishSummary, sendSize, statusWithdraws } from "./listing";

const portal = (over: Partial<Portal>): Portal => ({ id: "storia", name: "Storia", selected: false, state: "not_selected", configured: true, error: null, warning: null, publicUrl: null, missing: [], scheduled: false, ...over });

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
