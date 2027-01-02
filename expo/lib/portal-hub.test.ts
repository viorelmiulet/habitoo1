// MB3 — what the phone sends for portals: nothing without the agreement, the answer to a question or the CRM's numbers.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { portalLock } from "./listing";
import { BULK_MAX, type BulkPortal, type BulkState, bulkChanged, bulkExceeded, bulkPolls, bulkRequest, bulkShare, type HubAction, hubBlocked, hubRequest, hubTone, republishRequest, scheduleInput, scheduleOffer, scheduleStart, selectionLine, toggleListing } from "./portal-hub";

const action = (over: Partial<HubAction> = {}): HubAction => ({ id: "activate", label: "Activează portalul", style: "primary", question: null, questionDetail: null, confirmLabel: null, needsConsent: false, disabled: null, ...over });
const portal = (over: Partial<BulkPortal> = {}): BulkPortal => ({ id: "a", name: "Portal A", logos: [], selectable: true, change: 2, line: "2 se publică", ineligible: null, slots: null, exceeded: null, promotion: false, ...over });
const state = (portals: BulkPortal[]): BulkState => ({ title: "Publică pe portaluri", description: "", portals, blocked: null, warning: null, promoteLabel: "și promovează" });
const card = (over: Record<string, unknown> = {}) => ({ id: "zup", name: "ZUP", logos: [], selected: false, state: "not_selected", stateLabel: "Nepublicat", stateTone: "inactive", configured: true, error: null, warning: null, publicUrl: null, missing: [], scheduled: false, lock: null, slots: null, ...over }) as never;
const scheduling = { button: "Publicare programată", note: "Ora României.", save: "Programează", change: "Schimbă ora", publishNow: "Publică acum", cancel: "Anulează programarea", date: "2027-01-03", time: "08:00", minDate: "2027-01-02", maxDate: "2027-04-02" };

test("a direct activation is sent at once; a request waits for the agreement, a deactivation for its answer", () => {
  expect(hubRequest("direct-ro", action(), { consent: false, answered: false })).toEqual({ id: "direct-ro", action: "activate" });
  const request = action({ id: "request", needsConsent: true });
  expect(hubRequest("confirm-ro", request, { consent: false, answered: false })).toBeNull();
  expect(hubBlocked(request, false)).toBe("Bifează acordul de mai sus.");
  expect(hubRequest("confirm-ro", request, { consent: true, answered: false })).toEqual({ id: "confirm-ro", action: "request", consent: true });
  const off = action({ id: "deactivate", question: "Dezactivezi portalul pentru agenție?" });
  expect(hubRequest("direct-ro", off, { consent: false, answered: false })).toBeNull();
  expect(hubRequest("direct-ro", off, { consent: false, answered: true })).toEqual({ id: "direct-ro", action: "deactivate", confirmed: true });
});

test("a switched-off button and an action this build does not know send nothing", () => {
  const sent = action({ id: "request", disabled: "Cerere trimisă" });
  expect(hubRequest("p", sent, { consent: true, answered: true })).toBeNull();
  expect(hubBlocked(sent, true)).toBe("Cerere trimisă");
  expect(hubRequest("p", action({ id: "__unknown__" as never }), { consent: true, answered: true })).toBeNull();
  expect(hubTone("good")).toBe("good");
  expect(hubTone("altceva")).toBe("quiet");
});

test("the picked day and time travel as shown, Romania's wall clock", () => {
  expect(scheduleInput(new Date(2027, 0, 3, 8, 5))).toEqual({ date: "2027-01-03", time: "08:05" });
  expect(scheduleStart(card(), scheduling)?.getHours()).toBe(8);
  const moved = scheduleStart(card({ schedule: { at: "2027-07-01T05:30:00.000Z", label: "Programat: 01.07.2027, 08:30", date: "2027-07-01", time: "08:30" } }), scheduling);
  expect(moved ? scheduleInput(moved) : null).toEqual({ date: "2027-07-01", time: "08:30" });
  expect(scheduleStart(card(), undefined)).toBeNull();
});

test("the card offers a schedule only with the CRM's word and right", () => {
  expect(scheduleOffer(card({ canSchedule: true }), scheduling)).toEqual({ line: null, create: "Publicare programată", change: null, publishNow: null, cancel: null });
  expect(scheduleOffer(card({ canSchedule: false }), scheduling).create).toBeNull();
  const held = card({ scheduled: true, schedule: { at: "x", label: "Programat: 03.01.2027, 08:00", date: "2027-01-03", time: "08:00" }, canManageSchedule: true });
  expect(scheduleOffer(held, scheduling)).toEqual({ line: "Programat: 03.01.2027, 08:00", create: null, change: "Schimbă ora", publishNow: "Publică acum", cancel: "Anulează programarea" });
  expect(scheduleOffer(card({ scheduled: true, schedule: { at: "x", label: "Programat: 03.01.2027, 08:00", date: "2027-01-03", time: "08:00" }, canManageSchedule: false }), scheduling).cancel).toBeNull();
  // An older server: no words, no buttons, and the lock no longer sends the agent to the site.
  expect(scheduleOffer(card({ canSchedule: true }), undefined).create).toBeNull();
  const old = { ...(card({ scheduled: true }) as object) } as Record<string, unknown>;
  delete old["lock"];
  expect(portalLock(old as never)).toBe("Publicarea este programată.");
});

test("choosing listings: a tap adds or removes, never past the limit", () => {
  expect(toggleListing([], "a")).toEqual(["a"]);
  expect(toggleListing(["a", "b"], "a")).toEqual(["b"]);
  const full = Array.from({ length: BULK_MAX }, (_, i) => `p${i}`);
  expect(toggleListing(full, "nou")).toHaveLength(BULK_MAX);
  expect(selectionLine(0)).toBe("Atinge anunțurile pe care le alegi.");
  expect(selectionLine(1)).toBe("1 anunț ales");
  expect(selectionLine(5)).toBe("5 anunțuri alese");
  expect(selectionLine(25)).toBe("25 de anunțuri alese");
});

test("„Aplică” sends the listings and the ticked portals only with the CRM's numbers and the press", () => {
  const portals = [portal(), portal({ id: "b", change: 3, promotion: true }), portal({ id: "c", selectable: false, change: 0 })];
  const ticked = { a: true, b: true, c: true };
  expect(bulkChanged(portals, ticked)).toBe(5);
  const ask = { ids: ["1", "2"], state: state(portals), ticked, promoted: { b: true, a: true }, enabled: true, pressed: true };
  expect(bulkRequest(ask)).toEqual({ propertyIds: ["1", "2"], portals: [{ portalId: "a" }, { portalId: "b", promoted: true }], enabled: true, confirmed: true });
  expect(bulkRequest({ ...ask, pressed: false })).toBeNull();
  expect(bulkRequest({ ...ask, state: null })).toBeNull();
  expect(bulkRequest({ ...ask, ids: [] })).toBeNull();
  expect(bulkRequest({ ...ask, ticked: { c: true } })).toBeNull();
  expect(bulkRequest({ ...ask, ticked: {} })).toBeNull();
  // A withdrawal never carries a promotion.
  expect(bulkRequest({ ...ask, enabled: false })?.portals).toEqual([{ portalId: "a" }, { portalId: "b" }]);
});

test("a passed limit of slots and nothing to change stop the button", () => {
  const over = [portal({ exceeded: "Depășești limita de locuri pe Portal A." })];
  expect(bulkExceeded(over, { a: true })).toBe("Depășești limita de locuri pe Portal A.");
  expect(bulkExceeded(over, {})).toBeNull();
  expect(bulkRequest({ ids: ["1"], state: state(over), ticked: { a: true }, promoted: {}, enabled: true, pressed: true })).toBeNull();
  expect(bulkRequest({ ids: ["1"], state: state([portal({ change: 0 })]), ticked: { a: true }, promoted: {}, enabled: true, pressed: true })).toBeNull();
});

test("the progress is read while something runs, and once more right after a start", () => {
  const activity = (active: boolean, actions = 1) => ({ latest: null, active, note: null, actions: Array.from({ length: actions }, () => ({ enabled: true, title: "", line: "", active, total: 4, finished: 1, failed: 0, portals: [] })), listings: [] });
  expect(bulkPolls(null, true)).toBe(true);
  expect(bulkPolls(null, false)).toBe(false);
  expect(bulkPolls(activity(true), false)).toBe(true);
  expect(bulkPolls(activity(false), false)).toBe(false);
  expect(bulkPolls(activity(false, 0), true)).toBe(true);
  expect(bulkShare({ total: 4, finished: 1 })).toBe(0.25);
  expect(bulkShare({ total: 0, finished: 0 })).toBe(0);
});

test("the republication starts only from the button shown with the CRM's numbers", () => {
  const view = { title: "", description: "", feeds: "", scope: "mine" as const, scopes: [], summary: "", developments: null, lines: [], blocked: null, canStart: true, startLabel: "Republică", activeBatchId: null, batch: null };
  expect(republishRequest(view, true)).toEqual({ scope: "mine", confirmed: true });
  expect(republishRequest(view, false)).toBeNull();
  expect(republishRequest({ ...view, canStart: false }, true)).toBeNull();
  expect(republishRequest(null, true)).toBeNull();
});

test("the screens ask no password or key and read portals only through the store", () => {
  const read = (path: string) => readFileSync(join(import.meta.dir, "..", path), "utf8");
  for (const path of ["app/agency-portals/index.tsx", "app/agency-portals/[id].tsx", "app/portal-bulk.tsx", "app/portal-republish.tsx"]) {
    const source = read(path);
    expect([path, /secureTextEntry|<Input|TextInput/.test(source)]).toEqual([path, false]);
    expect([path, /api\.gen"|supabase|fetch\(/.test(source.replace(/import type [^;]+;/g, ""))]).toEqual([path, false]);
  }
  // The property list and the publishing screen keep every write in the store too.
  expect(read("app/portal-bulk.tsx")).toContain("bulkRequest(");
  expect(read("app/agency-portals/[id].tsx")).toContain("hubRequest(");
  expect(read("app/portal-republish.tsx")).toContain("republishRequest(");
});
