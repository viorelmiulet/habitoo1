import { expect, test } from "bun:test";

import type { Lead } from "./data";
import { leadByline, leadFilters, leadMatches, leadMeta, leadSearchText, nextStage, placeInStage, shiftCounts, stageCount } from "./leads";

const lead = (over: Partial<Lead>): Lead => ({ id: "a", name: "Client Exemplu", phone: null, wants: "", source: "", stage: "new", createdAt: "2026-12-23T08:00:00.000Z", propertyId: null, propertyTitle: null, ...over });

test("the filters: Toate first with the sum, then only stages with leads, in pipeline order", () => {
  const filters = leadFilters({ won: 4, new: 3, viewing: 2, contacted: 0, lost: 1 });
  expect(filters.map((f) => f.label)).toEqual(["Toate", "Noi", "La vizionare", "Câștigați", "Pierduți"]);
  expect(filters.map((f) => f.count)).toEqual([10, 3, 2, 4, 1]);
  expect(filters.map((f) => f.stage)).toEqual([null, "new", "viewing", "won", "lost"]);
  expect(filters[0]?.key).toBe("all");
});

test("the filters: without counts only Toate, with no number", () => {
  expect(leadFilters(null)).toEqual([{ key: "all", stage: null, label: "Toate", count: null }]);
  expect(leadFilters(undefined)).toEqual([{ key: "all", stage: null, label: "Toate", count: null }]);
  expect(leadFilters({})).toEqual([{ key: "all", stage: null, label: "Toate", count: 0 }]);
});

test("the filters: the chosen stage stays in the row when it empties", () => {
  expect(leadFilters({ new: 2 }, "offer").map((f) => [f.label, f.count])).toEqual([["Toate", 2], ["Noi", 2], ["Cu ofertă", 0]]);
  expect(leadFilters({ new: 2 }, null).map((f) => f.label)).toEqual(["Toate", "Noi"]);
});

test("the line with the source and the property: both, one, none", () => {
  expect(leadMeta({ source: "Site-ul agenției", propertyTitle: "Apartament 2 camere, bloc nou" })).toBe("Site-ul agenției · Apartament 2 camere, bloc nou");
  expect(leadMeta({ source: "Telefon", propertyTitle: null })).toBe("Telefon");
  expect(leadMeta({ source: "", propertyTitle: "Casă cu grădină" })).toBe("Casă cu grădină");
  expect(leadMeta({ source: "  ", propertyTitle: null })).toBe("");
  expect(leadMeta({ source: "" })).toBe("");
});

test("counts follow a lead that moves, is added or is removed", () => {
  expect(shiftCounts({ new: 2, contacted: 1 }, "new", "contacted")).toEqual({ new: 1, contacted: 2 });
  expect(shiftCounts({ new: 2 }, null, "new")).toEqual({ new: 3 });
  expect(shiftCounts({ new: 1 }, "new", null)).toEqual({ new: 0 });
  expect(shiftCounts({}, "offer", "won")).toEqual({ offer: 0, won: 1 });
  expect(shiftCounts(null, "new", "won")).toBeNull();
  expect(stageCount({ new: 2 }, "new")).toBe(2);
  expect(stageCount({ new: 2 }, "won")).toBe(0);
  expect(stageCount(null, "new")).toBeNull();
});

test("a stage list drops a lead that left and takes one that arrived, newest first", () => {
  const older = lead({ id: "a", createdAt: "2026-12-22T08:00:00.000Z" });
  const newer = lead({ id: "b", createdAt: "2026-12-23T08:00:00.000Z" });
  expect(placeInStage([newer, older], "new", { ...older, stage: "contacted" }).map((l) => l.id)).toEqual(["b"]);
  expect(placeInStage([older], "new", newer).map((l) => l.id)).toEqual(["b", "a"]);
  expect(placeInStage([newer, older], "new", null, "b").map((l) => l.id)).toEqual(["a"]);
  expect(placeInStage([older], "new", { ...older, name: "Alt nume" })[0]?.name).toBe("Alt nume");
});

test("the next stage: one step along the pipeline, none at the end or outside it", () => {
  expect(nextStage("new")).toBe("contacted");
  expect(nextStage("contacted")).toBe("qualified");
  expect(nextStage("qualified")).toBe("viewing");
  expect(nextStage("viewing")).toBe("offer");
  expect(nextStage("offer")).toBe("negotiation");
  expect(nextStage("negotiation")).toBe("transaction");
  expect(nextStage("transaction")).toBe("won");
  expect(nextStage("won")).toBeNull();
  expect(nextStage("lost")).toBeNull();
  expect(nextStage("__unknown__")).toBeNull();
});

test("the line under the name on a lead's page", () => {
  expect(leadByline("Storia", "acum 12 minute")).toBe("Storia · primit acum 12 minute");
  expect(leadByline("  ", "ieri")).toBe("primit ieri");
  expect(leadByline(null, "")).toBe("");
});

test("a search needs two characters; shorter text, or only signs, searches for nothing", () => {
  expect(leadSearchText(" a ")).toBeNull();
  expect(leadSearchText("")).toBeNull();
  expect(leadSearchText("%,_")).toBeNull();
  expect(leadSearchText(" st ")).toBe("st");
  expect(leadMatches(lead({ name: "Mihai Stan" }), "x")).toBe(true);
});

test("a lead answers a search by name, by what it wants or by its property, without diacritics or capitals", () => {
  const mihai = lead({ name: "Mihai Stănescu", wants: "2 camere lângă parc", propertyTitle: "Garsonieră, Titan" });
  expect(leadMatches(mihai, "stanes")).toBe(true);
  expect(leadMatches(mihai, "LANGA PARC")).toBe(true);
  expect(leadMatches(mihai, "titan")).toBe(true);
  expect(leadMatches(mihai, "popescu")).toBe(false);
});

test("the signs the server drops from a search are dropped here too", () => {
  const ana = lead({ name: "Pop Ana", wants: "buget 100 000" });
  expect(leadMatches(ana, "Pop, Ana")).toBe(true);
  expect(leadMatches(ana, "pop_ana")).toBe(true);
  expect(leadMatches(ana, "(pop)  ana")).toBe(true);
  expect(leadMatches(ana, "ana pop")).toBe(false);
});

test("a lead answers a search by phone however the number is written", () => {
  const withPhone = lead({ name: "Client Exemplu", phone: "+40 755 550 106" });
  expect(leadMatches(withPhone, "0755 550 106")).toBe(true);
  expect(leadMatches(withPhone, "0755550106")).toBe(true);
  expect(leadMatches(withPhone, "+40755550")).toBe(true);
  expect(leadMatches(withPhone, "0040 755 550 106")).toBe(true);
  expect(leadMatches(withPhone, "550 106")).toBe(true);
  expect(leadMatches(withPhone, "07")).toBe(true);
  expect(leadMatches(withPhone, "0722")).toBe(false);
  expect(leadMatches(withPhone, "tel 0755")).toBe(false);
  expect(leadMatches(lead({ name: "Fără număr", phone: null }), "0755")).toBe(false);
});

test("what the server finds, the app does not turn away", () => {
  const withPhone = lead({ name: "Client Exemplu", phone: "+40755550106" });
  // a number typed with signs the server drops is still a number
  expect(leadMatches(withPhone, "(0755) 550 106")).toBe(true);
  expect(leadMatches(withPhone, "0755,550,106")).toBe(true);
  // a short text is looked for in the phone as written
  expect(leadMatches(withPhone, "+4")).toBe(true);
  // words kept in the phone field
  expect(leadMatches(lead({ name: "Client Exemplu", phone: "0755 550 106 soția" }), "soția")).toBe(true);
  // only the first 60 characters count
  const long = "a".repeat(60);
  expect(leadMatches(lead({ name: long }), `${long} și restul textului`)).toBe(true);
});
