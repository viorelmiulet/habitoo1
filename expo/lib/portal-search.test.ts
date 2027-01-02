import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { portalChanges } from "./developments";
import { extraChecks, type Portal, portalChecks, type PublishingExtra } from "./listing";
import { PORTAL_SEARCH_EMPTY, PORTAL_SEARCH_LABEL, PORTAL_SEARCH_MIN, PORTAL_SEARCH_SHOW_ALL, portalMatchesSearch, searchPortals } from "./portal-search";

// Invented portals only.
const LIST = [
  { id: "storia", name: "Storia.ro" },
  { id: "romimo", name: "Publi24.ro + Romimo.ro" },
  { id: "cauta-ro", name: "cauta.ro" },
  { id: "primul_anunt", name: "PrimulAnunț.ro" },
  { id: "portal-fictiv", name: "Portal Fictiv" },
  { id: "alt-portal", name: "Alt portal" },
];
const ids = (query: string, list = LIST, total?: number) => searchPortals(list, query, total).visible.map((p) => p.id);

test("the site's words and threshold", () => {
  expect([PORTAL_SEARCH_MIN, PORTAL_SEARCH_LABEL, PORTAL_SEARCH_EMPTY, PORTAL_SEARCH_SHOW_ALL]).toEqual([6, "Caută un portal", "Niciun portal găsit", "Arată toate"]);
});

test("matches without capitals, diacritics or signs, by name, identifier and the pair's name", () => {
  for (const query of ["cauta ro", "Căuta", "CAUTA-RO", "  cauta_ro "]) expect(ids(query)).toEqual(["cauta-ro"]);
  expect(ids("primul anunt")).toEqual(["primul_anunt"]);
  expect(ids("olx")).toEqual(["storia"]);
  expect(ids("publi24")).toEqual(["romimo"]);
  expect(ids("portal")).toEqual(["portal-fictiv", "alt-portal"]);
  expect(portalMatchesSearch("olx", { id: "vdi", name: "VDI" })).toBe(false);
  expect(ids(" . - ")).toEqual(LIST.map((p) => p.id));
});

test("under 6 portals there is no field and nothing is hidden", () => {
  const five = LIST.slice(0, 5);
  const found = searchPortals(five, "cauta");
  expect([found.shown, found.searching, found.empty, found.visible.length]).toEqual([false, false, false, 5]);
  // The property's first three cards are not portals: 3 cards + 5 portals still has no field.
  expect(searchPortals([...LIST, { id: "x", name: "X" }, { id: "y", name: "Y" }], "cauta", 5).shown).toBe(false);
  expect(searchPortals(LIST, "").shown).toBe(true);
});

test("no result: the message takes the list's place, and an empty search shows everything again", () => {
  const none = searchPortals(LIST, "zzz");
  expect([none.shown, none.searching, none.empty, none.visible]).toEqual([true, true, true, []]);
  const again = searchPortals(LIST, "");
  expect([again.empty, again.visible.length]).toEqual([false, 6]);
});

test("a ticked portal hidden by the search stays ticked and leaves with „Publică”", () => {
  const portals = LIST.map((p, i) => ({ ...p, selected: i === 0, scheduled: false, lock: null })) as unknown as Portal[];
  const extras = [{ id: "collab", name: "Colaborare Habitoo", selected: false, lock: null }] as unknown as PublishingExtra[];
  const changed = { "alt-portal": true, collab: true };
  const found = searchPortals([...extras, ...portals], "cauta", portals.length);
  expect(found.visible.map((p) => p.id)).toEqual(["cauta-ro"]);
  // What is sent is built from the whole list, whatever the search shows.
  const sent = portalChecks(portals, changed);
  expect(sent).toHaveLength(6);
  expect(sent.filter((c) => c.enabled).map((c) => c.portalId)).toEqual(["storia", "alt-portal"]);
  expect(extraChecks(extras, changed)).toEqual([{ id: "collab", enabled: true }]);
});

test("a development's hidden tick is still saved", () => {
  const cards = LIST.map((p) => ({ ...p, checked: false, locked: null }));
  const draft = { "alt-portal": true };
  expect(searchPortals(cards, "storia").visible.map((c) => c.id)).toEqual(["storia"]);
  expect(portalChanges(cards, draft)).toEqual([{ portalKey: "alt-portal", enabled: true }]);
});

test("both screens draw the found rows, send the whole list and keep the list above the keyboard", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const property = read("app/property-portals.tsx");
  expect(property).toContain("data={search.visible}");
  expect(property).toContain("searchPortals(rows, query, portals.length)");
  expect(property).toContain("const checks = portalChecks(portals, changed);");
  const development = read("app/developments/portals.tsx");
  expect(development).toContain("data={search.visible}");
  expect(development).toContain("portalChanges(data.cards, draft)");
  for (const screen of [property, development]) {
    expect(screen).toContain("<PortalSearchField value={query} onChange={setQuery} />");
    expect(screen).toContain("<PortalSearchEmpty onReset={() => setQuery(\"\")} />");
    expect(screen).toContain("KeyboardAvoidingView");
    expect(screen).toContain('keyboardShouldPersistTaps="handled"');
  }
});
