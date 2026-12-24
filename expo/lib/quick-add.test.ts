import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ACTIVITY_KINDS } from "./agenda";
import { QUICK_ADD, QUICK_ADD_CANCEL, QUICK_ADD_HEADING, QUICK_ADD_TITLE, VIEWING_KIND, quickAddLabel } from "./quick-add";
import { tabAction } from "./tabs";

describe("meniul „Adăugare rapidă”", () => {
  it("are opțiunile și rutele de pe site, în ordinea modelului aprobat, fără Contract", () => {
    expect(QUICK_ADD.map((o) => [o.label, o.pathname])).toEqual([
      ["Proprietate", "/property-form"],
      ["Lead", "/new-lead"],
      ["Contact", "/contact-form"],
      ["Cerere", "/request-form"],
      ["Vizionare", "/activity-form"],
      ["Activitate", "/activity-form"],
    ]);
    expect(QUICK_ADD_CANCEL).toBe("Renunță");
  });

  it("Vizionare deschide formularul de activitate cu tipul de vizionare și titlul „Vizionare”", () => {
    const viewing = QUICK_ADD.find((o) => o.label === "Vizionare");
    expect(viewing?.params).toEqual({ kind: "viewing", title: "Vizionare" });
    expect(ACTIVITY_KINDS.find((k) => k.value === VIEWING_KIND)?.label).toBe("Vizionare");
    for (const o of QUICK_ADD.filter((x) => x.label !== "Vizionare")) expect(o.params).toBeUndefined();
  });

  it("fiecare opțiune are o iconiță", () => {
    for (const o of QUICK_ADD) expect(o.icon.length).toBeGreaterThan(0);
    expect(new Set(QUICK_ADD.map((o) => o.icon)).size).toBe(QUICK_ADD.length);
  });

  it("fiecare opțiune are explicația ei", () => {
    expect(QUICK_ADD.map((o) => [o.label, o.hint])).toEqual([
      ["Proprietate", "apartament, casă, teren"],
      ["Lead", "nume și telefon"],
      ["Contact", "proprietar, client"],
      ["Cerere", "ce caută un client"],
      ["Vizionare", "zi, oră, client"],
      ["Activitate", "apel sau întâlnire"],
    ]);
    expect(QUICK_ADD_HEADING).toBe("Ce vrei să adaugi?");
    expect(quickAddLabel(QUICK_ADD[0]!)).toBe("Proprietate, apartament, casă, teren");
  });

  it("butonul „+” de jos deschide meniul, nu lead-ul nou", () => {
    expect(tabAction.title).toBe(QUICK_ADD_TITLE);
    expect(tabAction.title).toBe("Adăugare rapidă");
    expect(tabAction.href).toBe("/quick-add");
  });
});

describe("antetul ecranelor principale", () => {
  for (const screen of ["index", "properties", "leads", "clients"]) {
    it(`${screen} nu mai are butonul „+”, dar are butonul de jos`, () => {
      const source = readFileSync(join(import.meta.dir, "..", "app", "(tabs)", `${screen}.tsx`), "utf8");
      expect(source).not.toMatch(/icon=["']plus/);
      expect(source).not.toMatch(/icon:\s*["']plus/);
      expect(source).toContain("<TabActionFab action={tabAction} />");
    });
  }
});
