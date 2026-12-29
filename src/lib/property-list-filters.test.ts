import { describe, expect, it } from "vitest";
import {
  PROPERTY_QUICK_FILTERS,
  PROPERTY_TYPE_TABS,
  activeQuickFilter,
  applyQuickFilter,
  emptyPropertyListFilters,
  buildCityFilterOptions,
  buildDistrictFilterOptions,
  cityRawValues,
  isAtLeastFilter,
  normalizeCityFilterValue,
  normalizeSavedPropertyFilters,
  numericFilterValue,
  propertyListSearchFromState,
  selectedStatuses,
  propertyListSearchSchema,
  propertyListStateFromSearch,
  romaniaDateBoundary,
  shouldShowAdvancedFilters,
} from "./property-list-filters";

describe("filtrele listei de proprietăți", () => {
  it("bifa este implicit falsă și resetarea elimină filtrul din URL", () => {
    const state = propertyListStateFromSearch(propertyListSearchSchema.parse({}));
    expect(state.filters.showDevelopments).toBe(false);
    expect(propertyListSearchFromState(emptyPropertyListFilters, state.sort, 1, state.view)).toEqual({});
  });
  it("păstrează bifa în URL și filtrele salvate", () => {
    const state = propertyListStateFromSearch(propertyListSearchSchema.parse({ showDevelopments: "true" }));
    expect(state.filters.showDevelopments).toBe(true);
    expect(propertyListSearchFromState(state.filters, state.sort, 1, state.view)).toEqual({ showDevelopments: true });
    expect(normalizeSavedPropertyFilters({ showDevelopments: true }).showDevelopments).toBe(true);
    expect(normalizeSavedPropertyFilters({}).showDevelopments).toBe(false);
  });
  it.each(["any", "8ae5bcfa-7599-4842-a916-b63b0c6fc440"])("ansamblul %s din link sau filtru salvat activează bifa", (development) => {
    const state = propertyListStateFromSearch(propertyListSearchSchema.parse({ development, showDevelopments: false }));
    expect(state.filters.showDevelopments).toBe(true);
    expect(normalizeSavedPropertyFilters({ development }).showDevelopments).toBe(true);
    expect(propertyListSearchFromState(state.filters, state.sort, 1, state.view)).toEqual({ development, showDevelopments: true });
  });
  it.each(["imospot:error,vdi:error", "storia:auto_renew_on,storia:error", "imobiliare_ro:tl,romimo:promoted"])("păstrează promovarea %s în URL și filtre salvate", (promotion) => {
    const state = propertyListStateFromSearch(propertyListSearchSchema.parse({ promotion, page: 2 }));
    expect(state.filters.portal).toBe(promotion);
    expect(state.filters.promotion).toBe("");
    expect(propertyListSearchFromState(state.filters, state.sort, state.page, state.view)).toMatchObject({ portal: promotion, page: 2 });
    expect(normalizeSavedPropertyFilters({ promotion }).portal).toBe(promotion);
  });
  it("interpretează 5+ camere și 3+ băi ca praguri minime", () => {
    expect(isAtLeastFilter("5+")).toBe(true);
    expect(numericFilterValue("5+")).toBe(5);
    expect(isAtLeastFilter("3+")).toBe(true);
    expect(numericFilterValue("3+")).toBe(3);
    expect(isAtLeastFilter("2")).toBe(false);
  });

  it("păstrează intervalul de etaj și convertește filtrul vechi", () => {
    expect(normalizeSavedPropertyFilters({ floorMin: "0", floorMax: "4" })).toMatchObject({
      floorMin: "0",
      floorMax: "4",
    });
    expect(normalizeSavedPropertyFilters({ floor: "2" })).toMatchObject({
      floorMin: "2",
      floorMax: "2",
    });
  });

  it("expune toate tab-urile de tip în ordinea cerută", () => {
    expect(PROPERTY_TYPE_TABS.map((tab) => tab.label)).toEqual([
      "Toate",
      "Apartamente",
      "Case / Vile",
      "Terenuri",
      "Spații birouri",
      "Spații comerciale",
      "Spații industriale",
    ]);
  });

  it("ascunde câmpurile avansate când grila este restrânsă", () => {
    expect(shouldShowAdvancedFilters(false)).toBe(false);
    expect(shouldShowAdvancedFilters(true)).toBe(true);
  });

  it("normalizează variantele București și filtrează pe toate valorile brute din grup", () => {
    const rows = [
      { city: "Bucureşti", district: "Militari", source: "immoflux" },
      { city: "București", district: "Drumul Taberei", source: "manual" },
      { city: "Bucureşti Sectorul 6", district: "Militari", source: "immoflux" },
      { city: "Cluj-Napoca", district: "Centru", source: "manual" },
    ];
    const options = buildCityFilterOptions(rows);

    expect(normalizeCityFilterValue("Bucureşti Sectorul 6")).toBe("București");
    expect(options.find((option) => option.value === "București")).toMatchObject({ count: 3 });
    expect(cityRawValues(options, "București")).toEqual([
      "Bucureşti",
      "București",
      "Bucureşti Sectorul 6",
    ]);
  });

  it("arată și numără numai zonele orașului selectat", () => {
    const rows = [
      { city: "Bucureşti", district: "Militari", source: "immoflux" },
      { city: "Bucureşti Sectorul 6", district: "Militari", source: "manual" },
      { city: "București", district: "Drumul Taberei", source: "manual" },
      { city: "Cluj-Napoca", district: "Centru", source: "manual" },
    ];
    const cities = buildCityFilterOptions(rows);

    expect(buildDistrictFilterOptions(rows, "București", cities)).toEqual([
      { value: "Drumul Taberei", label: "Drumul Taberei", count: 1 },
      { value: "Militari", label: "Militari", count: 2 },
    ]);
  });

  it("calculează începutul și sfârșitul zilei în ora României", () => {
    expect(romaniaDateBoundary("2026-09-30", "start")).toBe("2026-09-29T21:00:00.000Z");
    expect(romaniaDateBoundary("2026-09-30", "end")).toBe("2026-09-30T20:59:59.999Z");
    expect(romaniaDateBoundary("2026-01-15", "start")).toBe("2026-01-14T22:00:00.000Z");
    expect(romaniaDateBoundary("2026-01-15", "end")).toBe("2026-01-15T21:59:59.999Z");
  });

  it("citește filtrele, sortarea, pagina și modul din URL", () => {
    const state = propertyListStateFromSearch(propertyListSearchSchema.parse({
      q: "Militari",
      type: "apartment",
      portal: "romimo:published",
      favoritesOnly: true,
      sort: "price_asc",
      page: "3",
      view: "grid",
    }));

    expect(state).toMatchObject({
      filters: { q: "Militari", type: "apartment", portal: "romimo:published", favoritesOnly: true },
      sort: "price_asc",
      page: 3,
      view: "grid",
    });
  });

  it("scrie în URL numai valorile diferite de cele implicite", () => {
    const defaults = propertyListStateFromSearch(propertyListSearchSchema.parse({}));
    expect(propertyListSearchFromState(defaults.filters, defaults.sort, defaults.page, defaults.view)).toEqual({});

    expect(defaults.view).toBe("grid");
    expect(propertyListSearchFromState(
      { ...defaults.filters, city: "București", mine: true },
      "updated_desc",
      2,
      "list",
    )).toEqual({ city: "București", mine: true, sort: "updated_desc", page: 2, view: "list" });
  });

  it("cardurile sunt vederea implicită, iar lista aleasă se scrie în URL ca să fie ținută minte", () => {
    const state = propertyListStateFromSearch(propertyListSearchSchema.parse({ view: "list" }));
    expect(state.view).toBe("list");
    expect(propertyListSearchFromState(state.filters, state.sort, state.page, state.view)).toEqual({ view: "list" });
    expect(propertyListStateFromSearch(propertyListSearchSchema.parse({ view: "altceva" })).view).toBe("grid");
  });

  describe("filtrele rapide", () => {
    const start = propertyListStateFromSearch(propertyListSearchSchema.parse({})).filters;
    const others = { ...start, q: "Zona Test", city: "Oraș de probă", rooms: "2", portal: "portal-a:published", mine: true, favoritesOnly: true };

    it("au ordinea și denumirile din model", () => {
      expect(PROPERTY_QUICK_FILTERS.map((f) => f.label)).toEqual(["Toate", "De vânzare", "De închiriat", "Ciorne"]);
      expect(activeQuickFilter(start)).toBe("all");
    });

    it("schimbă doar tranzacția sau valabilitatea și lasă neatinse celelalte filtre", () => {
      const sale = applyQuickFilter(others, "sale");
      expect(sale).toEqual({ ...others, transaction: "sale" });
      expect(activeQuickFilter(sale)).toBe("sale");
      const rent = applyQuickFilter(sale, "rent");
      expect(rent).toEqual({ ...others, transaction: "rent" });
      const drafts = applyQuickFilter(rent, "drafts");
      expect(drafts).toEqual({ ...others, transaction: "all", statuses: "draft" });
      expect(activeQuickFilter(drafts)).toBe("drafts");
      expect(selectedStatuses(drafts)).toEqual(["draft"]);
      expect(applyQuickFilter(drafts, "all")).toEqual(others);
    });

    it("păstrează valabilitatea aleasă în panou și nu apasă niciun buton pentru o combinație fără buton", () => {
      const chosen = { ...start, statuses: "active,reserved" };
      expect(applyQuickFilter(chosen, "rent")).toEqual({ ...chosen, transaction: "rent" });
      expect(activeQuickFilter({ ...chosen, transaction: "rent" })).toBe("rent");
      expect(applyQuickFilter(applyQuickFilter(chosen, "drafts"), "sale").statuses).toBe("");
      expect(activeQuickFilter({ transaction: "rent", statuses: "draft" })).toBeNull();
    });

    it("se scriu în URL ca filtrele obișnuite", () => {
      expect(propertyListSearchFromState(applyQuickFilter(start, "rent"), "created_desc", 1, "grid")).toEqual({ transaction: "rent" });
      expect(propertyListSearchFromState(applyQuickFilter(start, "drafts"), "created_desc", 1, "grid")).toEqual({ statuses: "draft" });
      expect(propertyListSearchFromState(applyQuickFilter(applyQuickFilter(start, "drafts"), "all"), "created_desc", 1, "grid")).toEqual({});
    });
  });

  it("citește și scrie view=publish în URL", () => {
    const state = propertyListStateFromSearch(propertyListSearchSchema.parse({ view: "publish" }));
    expect(state.view).toBe("publish");
    expect(propertyListSearchFromState(state.filters, state.sort, state.page, state.view)).toEqual({ view: "publish" });
  });
});

import { agentFilterClause, buildAgentFilterOptions, showMainAgentFilter, UNASSIGNED_AGENT_FILTER } from "./property-list-filters";

describe("filtrul Agent", () => {
  it("„Nealocate” filtrează anunțurile fără agent", () => {
    expect(agentFilterClause(UNASSIGNED_AGENT_FILTER)).toEqual({ kind: "unassigned" });
    expect(agentFilterClause("all")).toEqual({ kind: "none" });
    expect(agentFilterClause("u1")).toEqual({ kind: "agent", id: "u1" });
  });

  it("agentul fără drept să vadă alte anunțuri nu vede filtrul; adminul și superadminul da", () => {
    expect(showMainAgentFilter({ isAdmin: false, isSuperadmin: false })).toBe(false);
    expect(showMainAgentFilter({ isAdmin: true, isSuperadmin: false })).toBe(true);
    expect(showMainAgentFilter({ isAdmin: false, isSuperadmin: true })).toBe(true);
  });

  it("numărul pe agent exclude arhivatele și șterse; inactivii doar cu anunțuri", () => {
    const options = buildAgentFilterOptions(
      [
        { id: "a", full_name: "Ana", is_active: true },
        { id: "b", full_name: "Bogdan", is_active: false },
        { id: "c", full_name: "Cristi", is_active: false },
      ],
      [
        { assigned_to: "a", status: "active", deleted_at: null },
        { assigned_to: "a", status: "archived", deleted_at: null },
        { assigned_to: "a", status: "active", deleted_at: "2026-10-01T00:00:00Z" },
        { assigned_to: "b", status: "sold", deleted_at: null },
        { assigned_to: "c", status: "archived", deleted_at: null },
        { assigned_to: null, status: "draft", deleted_at: null },
      ],
    );
    expect(options).toEqual([
      { value: "a", label: "Ana", count: 1 },
      { value: "b", label: "Bogdan (inactiv)", count: 1 },
      { value: UNASSIGNED_AGENT_FILTER, label: "Nealocate", count: 1 },
    ]);
  });
});

it("merges legacy portal and promotion in URL and saved views", () => {
  const config = { portal: "storia:published", promotion: "storia:auto_renew_on,imospot:error", q: "București" };
  const state = propertyListStateFromSearch(propertyListSearchSchema.parse(config));
  expect(state.filters.portal).toBe("storia:published,storia:auto_renew_on,imospot:error");
  expect(state.filters.promotion).toBe("");
  expect(normalizeSavedPropertyFilters(config)).toEqual(state.filters);
  expect(propertyListSearchFromState(state.filters, state.sort, state.page, state.view)).toEqual({ portal: "storia:published,storia:auto_renew_on,imospot:error", q: "București" });
});
