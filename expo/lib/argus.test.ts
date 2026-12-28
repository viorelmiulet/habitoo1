// MB2 — regulile ecranelor Argus de pe telefon. Date fictive.
import { describe, expect, test } from "bun:test";

import {
  activeArgusFilters,
  ARGUS_CACHE_MS,
  argusAdded,
  argusContactView,
  argusFacts,
  argusFilterProblem,
  argusNotConnected,
  argusPlaceSummary,
  argusPrice,
  argusProblem,
  argusSearchInput,
  argusTotal,
  freshAnswer,
  NO_ARGUS_FILTERS,
  toggleArgusArea,
  withArgusCity,
  withArgusCounty,
} from "./argus";

const county = { id: 8, name: "Brașov" };
const city = { id: 80, name: "Săcele" };
const area = { id: 801, name: "Centru" };

describe("filtrele", () => {
  test("fără alegeri, serverul primește o cerere goală: doar proprietari, prima pagină", () => {
    expect(argusSearchInput(NO_ARGUS_FILTERS, 1)).toEqual({});
    expect(activeArgusFilters(NO_ARGUS_FILTERS)).toBe(0);
  });

  test("alegerile ajung la server; „Toți” este un filtru", () => {
    const filters = { ...NO_ARGUS_FILTERS, transaction: "rent" as const, county, city, areas: [area], propertyType: { id: 1, label: "Apartament" }, rooms: [3, 1], priceMax: "500", surfaceMin: "40", listedBy: "all" as const };
    expect(argusSearchInput(filters, 2)).toEqual({ page: 2, transaction: "rent", propertyType: 1, rooms: [1, 3], priceMax: 500, surfaceMin: 40, countyId: 8, cityId: 80, areaIds: [801], listedBy: "all" });
    expect(activeArgusFilters(filters)).toBe(7);
  });

  test("intervalele greșite sunt spuse înainte de căutare", () => {
    expect(argusFilterProblem({ ...NO_ARGUS_FILTERS, priceMin: "900", priceMax: "100" })).toBe("Prețul: „de la” e mai mare decât „până la”.");
    expect(argusFilterProblem({ ...NO_ARGUS_FILTERS, surfaceMin: "abc" })).toBe("Suprafața trebuie scris cu cifre.");
    expect(argusFilterProblem({ ...NO_ARGUS_FILTERS, priceMin: "-5" })).toBe("Prețul nu poate fi sub zero.");
    expect(argusFilterProblem({ ...NO_ARGUS_FILTERS, priceMin: "100", priceMax: "900" })).toBeNull();
  });

  test("alt județ uită localitatea și zonele; altă localitate uită zonele", () => {
    const chosen = { ...NO_ARGUS_FILTERS, county, city, areas: [area] };
    expect(withArgusCounty(chosen, { id: 9, name: "Cluj" })).toMatchObject({ county: { id: 9 }, city: null, areas: [] });
    expect(withArgusCounty(chosen, county)).toBe(chosen);
    expect(withArgusCity(chosen, { id: 81, name: "Predeal" })).toMatchObject({ city: { id: 81 }, areas: [] });
    expect(toggleArgusArea([area], area)).toEqual([]);
    expect(toggleArgusArea([], area)).toEqual([area]);
  });

  test("rândul de localizare", () => {
    expect(argusPlaceSummary(NO_ARGUS_FILTERS)).toBe("Toată țara");
    expect(argusPlaceSummary({ county, city: null, areas: [] })).toBe("Brașov");
    expect(argusPlaceSummary({ county, city, areas: [area] })).toBe("Centru, Săcele, Brașov");
    expect(argusPlaceSummary({ county, city, areas: [area, { id: 802, name: "Nord" }] })).toBe("2 zone, Săcele, Brașov");
  });
});

describe("textele", () => {
  test("preț, date, vechime și total", () => {
    expect(argusPrice({ price: 82000 })).toBe("82.000 €");
    expect(argusPrice({ price: null })).toBe("Preț nespecificat");
    expect(argusFacts({ propertyTypeLabel: "Apartament", rooms: 2, surface: 54.25, floor: "3/8" })).toBe("Apartament · 2 camere · 54,3 m² · etaj 3/8");
    expect(argusFacts({ propertyTypeLabel: null, rooms: 1, surface: null, floor: null })).toBe("o cameră");
    expect(argusAdded("2026-12-20")).toBe("adăugat 20.12.2026");
    expect(argusAdded(null)).toBeNull();
    expect(argusTotal(0)).toBe("Niciun rezultat");
    expect(argusTotal(1)).toBe("Un rezultat");
    expect(argusTotal(19)).toBe("19 rezultate");
    expect(argusTotal(1234)).toBe("1.234 de rezultate");
  });

  test("agenție neconectată: ce e de făcut și de către cine", () => {
    const agent = argusNotConnected({ canConnect: false });
    expect(agent.title).toBe("Argus nu este conectat pentru agenția ta");
    expect(agent.message).toContain("administratorul agenției");
    expect(agent.message).toContain("Setări → Integrări → Argus");
    const admin = argusNotConnected({ canConnect: true });
    expect(admin.message).toContain("de către tine");
    expect(admin.message).toContain("de pe site");
  });
});

describe("contactul la cerere", () => {
  test("până la apăsare nu există telefon, doar butonul", () => {
    expect(argusContactView({ step: "idle" }, true)).toEqual({ button: "Arată telefon", note: "Telefonul se cere de la Argus doar când apeși.", phones: [] });
    expect(argusContactView({ step: "loading" }, true).button).toBe("Se încarcă…");
  });

  test("după apăsare: telefoanele, lipsa lor sau motivul refuzului", () => {
    expect(argusContactView({ step: "done", phones: ["0700 000 001"] }, true)).toEqual({ button: null, note: null, phones: ["0700 000 001"] });
    expect(argusContactView({ step: "done", phones: [] }, true).note).toBe("Anunțul nu are un telefon disponibil. Îl găsești în anunțul original.");
    expect(argusContactView({ step: "done", phones: [] }, false).note).toBe("Anunțul nu are un telefon disponibil.");
    expect(argusContactView({ step: "failed", message: "Cota lunară Argus a fost depășită." }, true)).toEqual({ button: "Încearcă din nou", note: "Cota lunară Argus a fost depășită.", phones: [] });
  });
});

describe("aceeași căutare în 5 minute", () => {
  test("răspunsul păstrat se folosește până expiră", () => {
    const cache = new Map<string, { at: number; value: string }>([["k", { at: 1000, value: "v" }]]);
    expect(freshAnswer(cache, "k", 1000 + ARGUS_CACHE_MS - 1)).toBe("v");
    expect(freshAnswer(cache, "alta", 1000)).toBeUndefined();
    expect(freshAnswer(cache, "k", 1000 + ARGUS_CACHE_MS)).toBeUndefined();
    expect(cache.has("k")).toBe(false);
  });
});

describe("ce spune ecranul când Argus nu răspunde", () => {
  const api = (status: number, error?: string) => Object.assign(new Error(`Request failed with status ${status}`), { name: "ApiError", status, body: error ? { error } : null });

  test("limită depășită: titlul spune ce s-a întâmplat, mesajul e cel al serverului", () => {
    expect(argusProblem(api(429, "Cota lunară Argus a fost depășită."), "list")).toEqual({ kind: "server", title: "Limita Argus a fost atinsă", message: "Cota lunară Argus a fost depășită.", retry: true });
    expect(argusProblem(api(429), "list").message).toBe("Așteaptă puțin și încearcă din nou.");
  });

  test("cheie lipsă sau refuzată, anunț dispărut, fără internet, fără acces", () => {
    expect(argusProblem(api(409, "Agenția nu are o cheie API Argus salvată. Adaug-o în Setări → Integrări → Argus."), "list")).toMatchObject({ title: "Argus nu poate fi folosit acum", message: "Agenția nu are o cheie API Argus salvată. Adaug-o în Setări → Integrări → Argus." });
    expect(argusProblem(api(404, "Anunțul nu mai este disponibil."), "listing")).toMatchObject({ kind: "gone", retry: false });
    expect(argusProblem(new TypeError("Network request failed"), "list")).toMatchObject({ kind: "offline", title: "Fără internet", retry: true });
    expect(argusProblem(api(403, "Contul agenției este suspendat."), "list")).toMatchObject({ kind: "access", message: "Contul agenției este suspendat.", retry: false });
  });

  test("textul tehnic nu ajunge pe ecran", () => {
    for (const error of [api(500, "Internal error"), api(424, "Argus a respins cererea (HTTP 500)."), api(400, "Invalid input"), new Error("boom")]) {
      const shown = argusProblem(error, "list");
      expect(`${shown.title} ${shown.message}`).not.toMatch(/Request failed|Internal error|HTTP|Invalid input|boom/);
    }
  });
});
