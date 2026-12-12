import { beforeEach, describe, expect, it } from "vitest";
import { INDEX_PORTALS } from "./clickimob/index-feed";
import {
  FEED_NOT_PICKED_LABEL,
  FIXED_INDEX_FEED_PORTALS,
  feedNotPicked,
  feedNotPickedSentence,
  indexPickupLine,
  isIndexFeedPortal,
} from "./feed-pickup";
import { loadIndexFeedPickups, resetFeedPickupCache, type FeedPickupReader } from "./feed-pickup.server";

type LogRow = { endpoint: string; status: number; organization_id: string | null; created_at: string };

/** Jurnal simulat: filtrele, ordinea și limita se aplică efectiv pe rânduri. */
function fakeLogs(rows: LogRow[], failEndpoint?: string): FeedPickupReader & { tables: string[] } {
  const tables: string[] = [];
  return {
    tables,
    from(table) {
      tables.push(table);
      return {
        select() {
          let current = [...rows];
          let failed = false;
          const query = {
            eq(column: string, value: unknown) {
              if (column === "endpoint" && value === failEndpoint) failed = true;
              current = current.filter((r) => (r as Record<string, unknown>)[column] === value);
              return query;
            },
            is(column: string, value: null) {
              current = current.filter((r) => (r as Record<string, unknown>)[column] === value);
              return query;
            },
            order(column: string, options: { ascending: boolean }) {
              current.sort((a, b) => {
                const x = String((a as Record<string, unknown>)[column]);
                const y = String((b as Record<string, unknown>)[column]);
                return options.ascending ? x.localeCompare(y) : y.localeCompare(x);
              });
              return query;
            },
            limit(count: number) {
              current = current.slice(0, count);
              return query;
            },
            then<T>(resolve: (value: { data: { created_at: string }[] | null; error: unknown }) => T) {
              return Promise.resolve(failed ? { data: null, error: new Error("read failed") } : { data: current, error: null }).then(resolve);
            },
          };
          return query as never;
        },
      };
    },
  };
}

const NOW = new Date("2026-12-12T19:00:00Z");
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3600_000).toISOString();
const read = (portal: string, status: number, at: string): LogRow => ({ endpoint: `portal.${portal}.index`, status, organization_id: null, created_at: at });

const IMOBLI = { id: "imobli" };
const LOCUIT = { id: "locuit" };
const CLICKIMOB = { id: "clickimob" };
const STORIA = { id: "storia" };

/** Ce vede fila Publicare pentru un anunț bifat, afișat ca trimis. */
async function cellView(portal: { id: string; dynamic_feed?: boolean; integration_mode?: string }, name: string, rows: LogRow[], state = "published") {
  const pickups = await loadIndexFeedPickups(fakeLogs(rows), [portal], NOW);
  const notPicked = feedNotPicked({ pickups, portalId: portal.id, selected: true, state, hasPortalFeedback: false, now: NOW });
  return notPicked ? { label: FEED_NOT_PICKED_LABEL, sentence: feedNotPickedSentence(name, notPicked.lastAt) } : null;
}

beforeEach(() => resetFeedPickupCache());

describe("FD1: portalurile pe feed arată dacă portalul a preluat feedul", () => {
  it("ultima citire acum 3 zile: eticheta și propoziția cu data", async () => {
    const view = await cellView(IMOBLI, "Imobli.ro", [read("imobli", 200, ago(72)), read("imobli", 200, ago(200))]);
    expect(view).toEqual({
      label: "În feed – nepreluat de portal",
      sentence:
        "Anunțul e în feedul Habitoo, dar Imobli.ro nu a mai preluat feedul din 9 decembrie 2026. Anunțul nu apare pe portal până când portalul reia preluarea.",
    });
  });

  it("nicio citire: propoziția fără dată", async () => {
    const view = await cellView(LOCUIT, "Locuit.ro", []);
    expect(view).toEqual({
      label: "În feed – nepreluat de portal",
      sentence:
        "Anunțul e în feedul Habitoo, dar Locuit.ro nu a preluat încă feedul. Anunțul nu apare pe portal până când portalul reia preluarea.",
    });
  });

  it("citit acum 2 ore: afișarea rămâne neschimbată", async () => {
    expect(await cellView(CLICKIMOB, "ClickImob", [read("clickimob", 200, ago(2)), read("clickimob", 200, ago(90))])).toBeNull();
    expect(await cellView({ id: "imove" }, "iMove.ro", [read("imove", 200, ago(2))], "in_feed")).toBeNull();
  });

  it("pragul este de 48 de ore: exact 48 rămâne neschimbat, peste 48 devine nepreluat", async () => {
    expect(await cellView(IMOBLI, "Imobli.ro", [read("imobli", 200, ago(48))])).toBeNull();
    resetFeedPickupCache();
    expect(await cellView(IMOBLI, "Imobli.ro", [read("imobli", 200, ago(48.02))])).not.toBeNull();
  });

  it("citirile cu status 401 sau 429 nu contează ca preluare", async () => {
    const rows = [read("imobli", 401, ago(1)), read("imobli", 429, ago(2)), read("imobli", 503, ago(3)), read("imobli", 200, ago(96))];
    const pickups = await loadIndexFeedPickups(fakeLogs(rows), [IMOBLI], NOW);
    expect(pickups).toEqual({ imobli: ago(96) });
    resetFeedPickupCache();
    const view = await cellView(IMOBLI, "Imobli.ro", rows);
    expect(view?.sentence).toContain("nu a mai preluat feedul din 8 decembrie 2026.");
    resetFeedPickupCache();
    const never = await cellView(LOCUIT, "Locuit.ro", [read("locuit", 401, ago(1)), read("locuit", 429, ago(1))]);
    expect(never?.sentence).toContain("nu a preluat încă feedul.");
  });

  it("citirile altui portal sau ale altui endpoint nu contează", async () => {
    const rows = [read("clickimob", 200, ago(1)), { endpoint: "portal.imobli.feed", status: 200, organization_id: null, created_at: ago(1) }];
    expect(await loadIndexFeedPickups(fakeLogs(rows), [IMOBLI, CLICKIMOB], NOW)).toEqual({ imobli: null, clickimob: ago(1) });
  });

  it("portal cu trimitere directă: afișarea neschimbată și jurnalul nu e citit", async () => {
    const logs = fakeLogs([]);
    const pickups = await loadIndexFeedPickups(logs, [STORIA, { id: "housera" }, { id: "mvaimobiliare" }], NOW);
    expect(pickups).toEqual({});
    expect(logs.tables).toEqual([]);
    for (const id of ["storia", "housera", "mvaimobiliare"]) {
      expect(feedNotPicked({ pickups, portalId: id, selected: true, state: "published", hasPortalFeedback: false, now: NOW })).toBeNull();
    }
  });

  it("nebifat, în alte stări sau cu răspuns de la portal: afișarea neschimbată", () => {
    const pickups = { imobli: null };
    const base = { pickups, portalId: "imobli", selected: true, state: "published", hasPortalFeedback: false, now: NOW };
    expect(feedNotPicked(base)).toEqual({ lastAt: null });
    expect(feedNotPicked({ ...base, state: "in_feed" })).toEqual({ lastAt: null });
    expect(feedNotPicked({ ...base, selected: false })).toBeNull();
    expect(feedNotPicked({ ...base, hasPortalFeedback: true })).toBeNull();
    for (const state of ["error", "syncing", "selected", "not_selected", "withdrawn", "not_configured"]) {
      expect(feedNotPicked({ ...base, state })).toBeNull();
    }
  });

  it("jurnal necitit pentru un portal: acel portal rămâne neschimbat, celelalte se calculează", async () => {
    const pickups = await loadIndexFeedPickups(fakeLogs([read("locuit", 200, ago(100))], "portal.imobli.index"), [IMOBLI, LOCUIT], NOW);
    expect(pickups).toEqual({ locuit: ago(100) });
    expect(feedNotPicked({ pickups, portalId: "imobli", selected: true, state: "published", hasPortalFeedback: false, now: NOW })).toBeNull();
  });

  it("portalurile pe index: cele fixe și cele din SuperAdmin în modul feed", () => {
    expect([...FIXED_INDEX_FEED_PORTALS].sort()).toEqual(Object.keys(INDEX_PORTALS).sort());
    expect(isIndexFeedPortal({ id: "portal-nou", dynamic_feed: true, integration_mode: "feed" })).toBe(true);
    expect(isIndexFeedPortal({ id: "portal-nou", dynamic_feed: true })).toBe(true);
    expect(isIndexFeedPortal({ id: "cauta-ro", dynamic_feed: true, integration_mode: "api" })).toBe(false);
    expect(isIndexFeedPortal({ id: "propertybook-ro", dynamic_feed: true, integration_mode: "both" })).toBe(false);
    expect(isIndexFeedPortal({ id: "imobiliare_ro" })).toBe(false);
  });

  it("SuperAdmin: ultima preluare a indexului cu data și ora României sau Niciodată", () => {
    expect(indexPickupLine("2026-11-03T13:55:59Z")).toBe("Ultima preluare a indexului: 3 noiembrie 2026, 15:55");
    expect(indexPickupLine(null)).toBe("Ultima preluare a indexului: Niciodată");
  });
});
