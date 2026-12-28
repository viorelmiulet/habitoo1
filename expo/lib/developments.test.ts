// MB7 — the Ansambluri rules on the phone, with invented developments: the unsaved ticks, the changed fields of the
// edit form, the counts, the words for a failed load, the row in „Mai mult” and the demonstration data
// (a portal in work is locked, the others are free; a job moves on and ends; each start asks first).
import { expect, mock, test } from "bun:test";

import {
  allocateLabel,
  cardAnnouncement,
  cardTicked,
  cardToggle,
  developmentBusy,
  developmentFilterInput,
  type DevelopmentForm,
  type DevelopmentPortalCard,
  developmentProblem,
  developmentStatusOptions,
  developmentsTotal,
  developmentUnitsLine,
  formChanges,
  formDirty,
  jobProgress,
  keepDraft,
  mergeById,
  NO_DEVELOPMENT_FILTERS,
  portalChanges,
  portalChangesLine,
  portalInitialsOf,
  portalsBusy,
  toggleCandidate,
  unitsTotal,
} from "./developments";
import { MORE_GROUPS } from "./more";
mock.module("expo-asset", () => ({ Asset: { fromModule: (file: { default: string }) => ({ uri: file.default }) } }));
Bun.plugin({
  name: "picture-paths",
  setup(build) {
    build.onLoad({ filter: /\.(jpe?g|png)$/ }, ({ path }) => ({ exports: { default: path }, loader: "object" }));
  },
});
const sample = await import("./sample-data");

const card = (id: string, over: Partial<DevelopmentPortalCard> = {}): DevelopmentPortalCard => ({ id, name: id, logos: [], checked: false, parentOnly: false, locked: null, working: null, lines: [], error: null, link: null, resume: null, ...over });

test("„Ansambluri” stă în „Mai mult”, sub „Proprietăți”, ca în meniul site-ului", () => {
  const group = MORE_GROUPS.find((g) => g.title === "Proprietăți");
  expect(group?.rows.map((r) => [r.label, r.pathname])).toEqual([["Ansambluri", "/developments"]]);
  expect(MORE_GROUPS.map((g) => g.title)).toEqual([null, "Proprietăți", "Organizare", "Piață și marketing", "Cont"]);
});

test("căutarea și statusul gol nu se trimit; paginile cer de unde au rămas", () => {
  expect(developmentFilterInput(NO_DEVELOPMENT_FILTERS, 0)).toEqual({});
  expect(developmentFilterInput({ q: "  Parc ", status: "draft" }, 24)).toEqual({ q: "Parc", status: "draft", offset: 24 });
  expect(developmentStatusOptions([{ key: "active", label: "Activ" }])).toEqual([{ value: "", label: "Toate" }, { value: "active", label: "Activ" }]);
});

test("numărătorile se acordă în română", () => {
  expect([0, 1, 3, 20, 101].map(developmentsTotal)).toEqual(["Niciun ansamblu", "1 ansamblu", "3 ansambluri", "20 de ansambluri", "101 ansambluri"]);
  expect(developmentUnitsLine(0, 0)).toBe("Nicio unitate");
  expect(developmentUnitsLine(1, 1)).toBe("1 activă din o unitate");
  expect(developmentUnitsLine(29, 30)).toBe("29 active din 30 de unități");
  expect([0, 1, 6, 40].map(unitsTotal)).toEqual(["Nicio unitate", "1 unitate", "6 unități", "40 de unități"]);
  expect([0, 1, 2].map(portalChangesLine)).toEqual([null, "1 modificare nesalvată", "2 modificări nesalvate"]);
  expect([allocateLabel(0, false), allocateLabel(1, false), allocateLabel(4, false), allocateLabel(4, true)]).toEqual(["Alege anunțurile", "Alocă 1 anunț", "Alocă 4 anunțuri", "Se pornește…"]);
});

test("o pagină nouă nu repetă un rând deja arătat", () => {
  expect(mergeById([{ id: "a" }, { id: "b" }], [{ id: "b" }, { id: "c" }]).map((r) => r.id)).toEqual(["a", "b", "c"]);
});

test("progresul rămâne între 0 și 1", () => {
  expect(jobProgress({ processed: 3, total: 12, running: true })).toBe(0.25);
  expect(jobProgress({ processed: 20, total: 12, running: true })).toBe(1);
  expect(jobProgress({ processed: 0, total: 0, running: true })).toBe(0);
  expect(jobProgress({ processed: 0, total: 0, running: false })).toBe(1);
});

test("bifa unui portal liber se schimbă; a unuia blocat, nu; o bifă pusă la loc se uită", () => {
  const free = card("homezz");
  const locked = card("imobiliare", { checked: true, locked: "Se publică: 4 din 10 unități", working: "Se publică: 4 din 10 unități" });
  expect(cardToggle(locked, {})).toBeNull();
  const on = cardToggle(free, {});
  expect(on).toEqual({ homezz: true });
  expect(cardTicked(free, on!)).toBe(true);
  expect(cardToggle(free, on!)).toEqual({});
});

test("la salvare pleacă doar bifele schimbate, de pe portalurile libere", () => {
  const cards = [card("imobiliare", { checked: true }), card("homezz"), card("locuit", { checked: true, locked: "Se retrage: 1 din 5 unități" }), card("housera", { parentOnly: true })];
  const draft = { imobiliare: true, homezz: true, locuit: false, housera: false, necunoscut: true };
  expect(portalChanges(cards, draft)).toEqual([{ portalKey: "homezz", enabled: true }]);
  expect(portalChanges(cards, {})).toEqual([]);
  // După reîncărcare: portalul salvat între timp și cel intrat în lucru își pierd bifa din ciornă.
  expect(keepDraft([card("homezz", { checked: true }), card("imobiliare", { checked: true })], { homezz: true, imobiliare: false })).toEqual({ imobiliare: false });
});

test("cititorul de ecran aude numele, bifa, blocarea și rândurile cardului", () => {
  expect(cardAnnouncement(card("x", { name: "HomeZZ", lines: ["7 din 10 unități publicate"], locked: "Se publică: 4 din 10 unități" }), true)).toBe("HomeZZ, bifat, Se publică: 4 din 10 unități, 7 din 10 unități publicate");
  expect(cardAnnouncement(card("x", { name: "Locuit.ro" }), false)).toBe("Locuit.ro, nebifat");
  expect([portalInitialsOf("Imobiliare.ro"), portalInitialsOf("Storia — Cont dezvoltator"), portalInitialsOf("")]).toEqual(["IR", "SC", "?"]);
});

test("din formular pleacă doar câmpurile schimbate", () => {
  const saved = sample.sampleDevelopment("").form as DevelopmentForm;
  expect(formDirty(saved, { ...saved })).toBe(false);
  expect(formChanges(saved, { ...saved, name: "Alt nume", totalUnits: "44" })).toEqual({ name: "Alt nume", totalUnits: "44" });
});

test("la alocare un anunț se bifează și se debifează, cel mult până la limită", () => {
  expect(toggleCandidate([], "a", 2)).toEqual(["a"]);
  expect(toggleCandidate(["a"], "a", 2)).toEqual([]);
  expect(toggleCandidate(["a", "b"], "c", 2)).toEqual(["a", "b"]);
});

test("o încărcare eșuată se spune în română, cu propoziția CRM-ului când există", () => {
  expect(developmentProblem("offline", "list")).toMatchObject({ title: "Fără internet", retry: true });
  expect(developmentProblem("missing", "development", "Ansamblul nu mai există sau nu ai acces la el.")).toEqual({ kind: "gone", title: "Ansamblul nu mai există", message: "Ansamblul nu mai există sau nu ai acces la el.", retry: false });
  expect(developmentProblem("access", "list", "Contul agenției este suspendat.")).toMatchObject({ title: "Nu ai acces", message: "Contul agenției este suspendat.", retry: false });
  expect(developmentProblem("server", "portals")).toEqual({ kind: "server", title: "Portalurile nu au putut fi încărcate", message: "Încearcă din nou peste câteva momente.", retry: true });
  expect(developmentProblem("unknown", "resync").title).toBe("Verificarea nu a putut fi făcută");
});

test("datele demonstrative: listă, căutare, fișă și unități pe pagini", () => {
  const page = sample.sampleDevelopments(NO_DEVELOPMENT_FILTERS, 0);
  expect(page.total).toBe(3);
  expect(page.developments[0]).toMatchObject({ name: "Parcul Teilor Residence", activeUnits: 29, totalUnits: 30 });
  expect(sample.sampleDevelopments({ q: "lac", status: "" }, 0).developments.map((d) => d.name)).toEqual(["Vilele de la Lac"]);
  expect(sample.sampleDevelopments({ q: "", status: "draft" }, 0).total).toBe(1);
  const first = page.developments[0]!.id;
  expect(sample.sampleDevelopment(first).rows[0]).toEqual({ label: "Dezvoltator", value: "Dezvoltator Exemplu SRL" });
  expect(sample.sampleDevelopment(page.developments[1]!.id)).toMatchObject({ canEdit: false, form: null });
  const units = sample.sampleDevelopmentUnits(first, 0);
  expect([units.units.length, units.total, units.nextOffset]).toEqual([24, 30, 24]);
  expect(sample.sampleDevelopmentUnits(first, 24)).toMatchObject({ nextOffset: null });
  expect(sample.sampleDevelopmentUnits(first, 24).units).toHaveLength(6);
});

test("datele demonstrative: portalul în lucru e blocat, apoi se termină; debifarea și alocarea întreabă întâi", () => {
  const first = sample.sampleDevelopments(NO_DEVELOPMENT_FILTERS, 0).developments[0]!.id;
  let view = sample.sampleDevelopmentPortals(first);
  expect(portalsBusy(view)).toBe(true);
  expect(view.cards.filter((c) => c.locked !== null).map((c) => c.id)).toEqual(["homezz"]);
  expect(view.cards.find((c) => c.id === "imobiliare")?.resume?.label).toBe("Reia unitățile rămase (3)");
  view = sample.sampleDevelopmentPortals(first);
  view = sample.sampleDevelopmentPortals(first);
  view = sample.sampleDevelopmentPortals(first);
  expect(portalsBusy(view)).toBe(false);
  expect(view.last?.title).toBe("Ultima operație — HomeZZ");
  expect(sample.sampleDevelopmentPortalsSave([{ portalKey: "imobiliare", enabled: false }], false)).toEqual({ saved: false, message: null, question: "Retragi unitățile ansamblului de pe: Imobiliare.ro?" });
  expect(sample.sampleDevelopmentPortalsSave([{ portalKey: "locuit", enabled: true }], false).saved).toBe(true);
  expect(sample.sampleDevelopmentPortals(first).cards.find((c) => c.id === "locuit")).toMatchObject({ checked: true, locked: "Se publică: 0 din 12 unități" });

  expect(sample.sampleDevelopmentAllocate(["a", "b"], false)).toEqual({ started: false, message: "Se vor crea 2 copii noi cu referințe noi. Anunțurile originale rămân neschimbate." });
  expect(developmentBusy(sample.sampleDevelopment(first))).toBe(false);
  expect(sample.sampleDevelopmentAllocate(["a", "b"], true).started).toBe(true);
  expect(sample.sampleDevelopment(first).allocation).toMatchObject({ running: true, processed: 0, total: 2 });
  sample.sampleDevelopment(first);
  expect(sample.sampleDevelopment(first).allocation).toMatchObject({ running: false, line: "Finalizată: 2 din 2 anunțuri procesate." });

  expect(sample.sampleDevelopmentsResync("check")).toMatchObject({ canStart: true, started: false });
  expect(sample.sampleDevelopmentsResync("start")).toMatchObject({ started: true, canStart: false, message: "Resincronizarea a pornit în fundal." });
  expect(sample.sampleDevelopmentsResync("check")).toMatchObject({ canStart: false, message: "Toate ansamblurile sunt la zi." });
});
