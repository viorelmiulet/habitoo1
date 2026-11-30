// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { CRM_THEME_BOOTSTRAP, THEME_STORAGE_KEY } from "./theme-bootstrap";

let lastClasses: string[] = [];
function bootstrap(url: string, saved: string | null, systemDark = true, storageUnavailable = false) {
  document.documentElement.className = "";
  document.documentElement.style.colorScheme = "";
  localStorage.clear();
  if (saved !== null) localStorage.setItem(THEME_STORAGE_KEY, saved);
  const storage = storageUnavailable ? { getItem() { throw new Error("Storage denied"); } } : localStorage;
  const run = new Function("location", "localStorage", "matchMedia", "document", CRM_THEME_BOOTSTRAP);
  run(new URL(url), storage, () => ({ matches: systemDark }), document);
  lastClasses = [...document.documentElement.classList];
  const result = { scheme: document.documentElement.style.colorScheme,
    saved: storageUnavailable ? null : localStorage.getItem(THEME_STORAGE_KEY) };
  return result;
}

describe("tema CRM înainte de prima randare", () => {
  it("fără alegere salvată folosește light indiferent de sistem", () => {
    expect(bootstrap("https://crm.habitoo.ro/app", null)).toEqual({ scheme: "light", saved: null });
  });
  for (const preference of ["light", "dark"] as const) {
    it(`păstrează ${preference} salvat înainte de montarea React`, () => {
      expect(bootstrap("https://crm.habitoo.ro/app/properties", preference, preference === "light"))
        .toEqual({ scheme: preference, saved: preference });
    });
  }
  it("respectă o alegere system salvată", () => {
    expect(bootstrap("https://crm.habitoo.ro/app", "system")).toEqual({ scheme: "dark", saved: "system" });
  });
  it("stocarea indisponibilă nu împiedică light implicit", () => {
    expect(bootstrap("https://crm.habitoo.ro/app", null, true, true).scheme).toBe("light");
  });
  for (const url of ["https://www.habitoo.ro/", "https://www.habitoo.ro/app", "https://habitoo.ro/preturi", "http://localhost:8080/", "https://crm.habitoo.ro/login", "http://localhost:8080/application"]) {
    it(`nu aplică tema CRM pe ${url}`, () => {
      expect(bootstrap(url, "dark")).toEqual({ scheme: "", saved: "dark" });
    });
  }

  describe("paginile publice", () => {
    for (const url of ["https://www.habitoo.ro/", "https://habitoo.ro/preturi", "http://localhost:8080/", "https://crm.habitoo.ro/login"]) {
      it(`fără alegere salvată ${url} rămâne light, chiar cu sistemul pe dark`, () => {
        bootstrap(url, null, true);
        expect(lastClasses).toEqual([]);
      });
      it(`alegerea dark salvată marchează doar tema publică pe ${url}`, () => {
        bootstrap(url, "dark", false);
        expect(lastClasses).toEqual(["public-dark"]);
      });
    }
    it("alegerea light salvată se păstrează", () => {
      bootstrap("https://www.habitoo.ro/", "light", true);
      expect(lastClasses).toEqual([]);
    });
    it("în CRM alegerea dark marchează ambele teme", () => {
      bootstrap("https://crm.habitoo.ro/app", "dark", false);
      expect(lastClasses.sort()).toEqual(["app-deep", "dark", "public-dark"]);
    });
  });
});
