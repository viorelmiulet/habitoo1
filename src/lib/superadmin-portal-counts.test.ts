/**
 * MP3: numărul de anunțuri publicate pe portal din Dashboardul SuperAdmin folosește regula site-ului și a telefonului
 * (`computeOrgPortalStates` → `portalStateBucket`), nu `status = 'synced'`. Date inventate, fără rețea.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const catalog = vi.hoisted(() => ({ dynamic: [] as unknown[] }));
const state = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, reads: [] as string[] }));

function from(table: string) {
  const filters: ((row: Row) => boolean)[] = [];
  let head = false;
  state.reads.push(table);
  const rows = () => (state.tables[table] ?? []).filter((row) => filters.every((filter) => filter(row)));
  const query = {
    select: (_columns?: string, options?: { head?: boolean }) => { head = options?.head === true; return query; },
    eq: (column: string, value: unknown) => { filters.push((row) => row[column] === value); return query; },
    neq: (column: string, value: unknown) => { filters.push((row) => row[column] !== value); return query; },
    in: (column: string, values: unknown[]) => { filters.push((row) => values.includes(row[column])); return query; },
    is: (column: string, value: unknown) => { filters.push((row) => (row[column] ?? null) === value); return query; },
    not: () => query,
    order: () => query,
    range: () => query,
    limit: () => query,
    then: (resolve: (result: unknown) => unknown) =>
      Promise.resolve(head ? { data: null, count: rows().length, error: null } : { data: rows(), error: null }).then(resolve),
  };
  return query;
}

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (table: string) => from(table) } }));
vi.mock("@/lib/dynamic-feed-portals.server", () => ({ dynamicRegistryDefinitions: async () => catalog.dynamic }));
vi.mock("@/lib/site-feed/mapper", () => ({ isPropertyFeedEligible: (row: Row) => row["status"] === "active" }));

import type { PortalDefinition } from "@/lib/portals/registry";
import { loadPortalPublishedCounts, PORTAL_COUNTS_TTL_MS, resetPortalPublishedCountsCache, superadminPortalCountsCore } from "@/lib/superadmin-portal-counts.server";
import { publishedFigure, publishedLabel, tallyPublishedCells, withPublishedCounts, type PortalCard, type PortalPublishedTally } from "@/lib/superadmin-portals";

const A = "agentia-a";
const B = "agentia-b";
const DEMO = "agentia-demo";
const REVIEW = "agentia-verificator";

/** Portaluri inventate care preiau singure anunțurile: fără trimitere directă. */
const api = (id: string, name: string): PortalDefinition => ({
  id: id as PortalDefinition["id"], dynamic_feed: true, integration_mode: "api", display_name: name, description: "", logo: "X", status: "available",
  directions: ["habitoo_to_portal"], authentication: ["query_parameter"], capabilities: ["feed_pull"], configuration_schema: { fields: [] },
} as PortalDefinition);
catalog.dynamic = [api("cu-confirmari", "Portal Cu Confirmări Fictiv"), api("doar-feed", "Portal Doar Feed Fictiv")];

const FEED = ["cu-confirmari", "doar-feed"];
const property = (id: string, organization_id: string, over: Row = {}): Row => ({ id, organization_id, status: "active", publish_status: "published", deleted_at: null, ...over });
const pub = (property_id: string, organization_id: string, portal_key: string, enabled = true, status = "pending"): Row => ({ property_id, organization_id, portal_key, enabled, status });
const listing = (property_id: string, organization_id: string, portal: string, status: string): Row => ({ property_id, organization_id, portal, status });
const feedback = (property_id: string, organization_id: string, portal: string, status: string, environment = "live"): Row => ({ property_id, organization_id, portal, status, environment });
const connections = (organization_id: string): Row[] => [
  { id: `${organization_id}-hd`, organization_id, portal: "homedirect", status: "connected", activated: true, last_sync_status: null, last_sync_error: null },
  ...FEED.map((portal) => ({ id: `${organization_id}-${portal}`, organization_id, portal, status: "pending", activated: true, last_sync_status: null, last_sync_error: null })),
];

beforeEach(() => {
  resetPortalPublishedCountsCache();
  state.reads = [];
  state.tables = {
    organizations: [
      { id: A, name: "Agenția A Fictivă", is_demo: false, review_demo: false },
      { id: B, name: "Agenția B Fictivă", is_demo: false, review_demo: false },
      { id: DEMO, name: "Agenție de test", is_demo: true, review_demo: false },
      { id: REVIEW, name: "Agenție demonstrativă", is_demo: false, review_demo: true },
    ],
    properties: [
      property("a1", A), property("a2", A), property("a3", A), property("a4", A, { status: "sold" }),
      property("b1", B), property("d1", DEMO), property("r1", REVIEW),
    ],
    portal_connections: [A, B, DEMO, REVIEW].flatMap(connections),
    portal_api_keys: [A, B, DEMO, REVIEW].flatMap((organization_id) => FEED.map((portal) => ({ organization_id, portal, status: "active" }))),
    portal_operation_logs: [],
    portal_publications: [
      // Portal direct: două publicate, una cu eroare (rândul a rămas „synced”), una debifată.
      pub("a1", A, "homedirect", true, "synced"), pub("a2", A, "homedirect", true, "synced"), pub("a3", A, "homedirect", true, "synced"),
      pub("a4", A, "homedirect", false, "disabled"), pub("b1", B, "homedirect", true, "synced"),
      // Portal cu confirmări: a1 confirmat, a2 respins, a3 încă în feed fără răspuns, b1 confirmat.
      ...["a1", "a2", "a3"].map((id) => pub(id, A, "cu-confirmari")), pub("b1", B, "cu-confirmari"),
      // Portal fără confirmări: a1, a2 și b1 în feed; a4 bifat, dar vândut, deci în afara feedului.
      pub("a1", A, "doar-feed"), pub("a2", A, "doar-feed"), pub("a4", A, "doar-feed"), pub("b1", B, "doar-feed"),
      // Agențiile de test și demonstrative: totul bifat și publicat.
      ...[["d1", DEMO], ["r1", REVIEW]].flatMap(([id, org]) => [pub(id, org, "homedirect", true, "synced"), pub(id, org, "cu-confirmari"), pub(id, org, "doar-feed")]),
    ],
    portal_listings: [
      listing("a1", A, "homedirect", "published"), listing("a2", A, "homedirect", "updated"), listing("a3", A, "homedirect", "error"),
      listing("a4", A, "homedirect", "withdrawn"), listing("b1", B, "homedirect", "published"),
      listing("d1", DEMO, "homedirect", "published"), listing("r1", REVIEW, "homedirect", "published"),
    ],
    partner_api_publications: [
      feedback("a1", A, "cu-confirmari", "published"), feedback("a2", A, "cu-confirmari", "rejected"), feedback("b1", B, "cu-confirmari", "published"),
      feedback("d1", DEMO, "cu-confirmari", "published"), feedback("r1", REVIEW, "cu-confirmari", "published"),
      // Răspuns din mediul de test al agenției demonstrative: nu face din „doar-feed” un portal cu confirmări.
      feedback("d1", DEMO, "doar-feed", "published", "sandbox"),
    ],
  };
});

/** Cardurile așa cum le arată pagina: cele din Dashboard (fără număr) plus numărătoarea citită separat. */
const base = (portal: string): PortalCard => ({ portal, agencies: 2, published: null, failingAgencies: 0, state: "ok" });
const cards = async () => {
  const all = withPublishedCounts(["homedirect", "cu-confirmari", "doar-feed", "fara-anunturi"].map(base), await superadminPortalCountsCore());
  return new Map(all.map((card) => [card.portal, card]));
};

describe("Dashboard SuperAdmin: anunțuri publicate pe portal", () => {
  it("portal direct: numără publicările reale, nu rândurile rămase „synced”", async () => {
    const card = (await cards()).get("homedirect");
    expect(card?.published).toBe(3); // a1, a2, b1; a3 are eroare, a4 este debifat
    expect(card?.inFeed).toBeUndefined();
    expect(publishedLabel(card!)).toBe("3 publicate");
  });

  it("portal cu confirmări: numără confirmările, fără anunțul respins și fără cel rămas doar în feed", async () => {
    const card = (await cards()).get("cu-confirmari");
    expect(card?.published).toBe(2); // a1 și b1
    expect(card?.inFeed).toBeUndefined();
    expect(publishedLabel(card!)).toBe("2 publicate");
  });

  it("portal în feed fără confirmări: numără anunțurile eligibile și le marchează „în feed”", async () => {
    const card = (await cards()).get("doar-feed");
    expect(card?.published).toBe(3); // a1, a2, b1; a4 este vândut
    expect(card?.inFeed).toBe(true);
    expect(publishedLabel(card!)).toBe("3 anunțuri în feed");
  });

  it("agențiile de test și demonstrative nu se numără și nu se citesc", async () => {
    state.reads = [];
    const counts = await superadminPortalCountsCore();
    expect(counts).toEqual({ homedirect: { published: 3, inFeed: false }, "cu-confirmari": { published: 2, inFeed: false }, "doar-feed": { published: 3, inFeed: true } });
    // Două agenții reale: câte o citire de anunțuri pentru fiecare, niciuna pentru celelalte două.
    expect(state.reads.filter((table) => table === "properties")).toHaveLength(2);
    // Cu ele numărate, cifrele ar fi cu două mai mari.
    resetPortalPublishedCountsCache();
    expect((await loadPortalPublishedCounts([A, B, DEMO, REVIEW])).get("homedirect")?.published).toBe(5);
  });

  it("un portal fără niciun anunț publicat are zero; fără numărătoare cardul arată „–”", async () => {
    expect(publishedLabel((await cards()).get("fara-anunturi")!)).toBe("fără publicări");
    expect(publishedLabel(base("homedirect"))).toBe("–");
  });

  it("a doua cerere în câteva minute nu mai citește nimic; după expirare citește din nou", async () => {
    vi.useFakeTimers();
    try {
      await loadPortalPublishedCounts([A, B]);
      state.reads = [];
      await loadPortalPublishedCounts([B, A]);
      expect(state.reads).toEqual([]);
      vi.advanceTimersByTime(PORTAL_COUNTS_TTL_MS + 1);
      await loadPortalPublishedCounts([A, B]);
      expect(state.reads).toContain("portal_publications");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("reguli pure", () => {
  it("adună numai stările din grupa „Publicate” a site-ului", () => {
    const tally = new Map<string, PortalPublishedTally>();
    tallyPublishedCells(tally, [
      { portalId: "x", state: "published" }, { portalId: "y", state: "in_feed" }, { portalId: "x", state: "error" },
      { portalId: "x", state: "withdrawn" }, { portalId: "x", state: "expired" }, { portalId: "x", state: "syncing" }, { portalId: "x", state: "selected" },
    ]);
    expect(tally.get("x")).toEqual({ confirmed: 1, inFeed: 0 });
    expect(tally.get("y")).toEqual({ confirmed: 0, inFeed: 1 });
  });

  it("confirmările au prioritate; fără ele se arată feedul, marcat", () => {
    expect(publishedFigure({ confirmed: 4, inFeed: 9 }, true)).toEqual({ published: 4, inFeed: false });
    expect(publishedFigure({ confirmed: 0, inFeed: 9 }, true)).toEqual({ published: 0, inFeed: false });
    expect(publishedFigure({ confirmed: 0, inFeed: 9 }, false)).toEqual({ published: 9, inFeed: true });
    expect(publishedFigure({ confirmed: 7, inFeed: 0 }, false)).toEqual({ published: 7, inFeed: false });
    expect(publishedFigure(undefined, false)).toEqual({ published: 0, inFeed: false });
  });

  it("etichete: „în feed” lângă număr, cu „de” de la 20 și singular corect", () => {
    const card = (published: number, inFeed?: boolean) => ({ portal: "x", agencies: 1, published, inFeed, failingAgencies: 0, state: "ok" as const });
    expect(publishedLabel(card(1, true))).toBe("1 anunț în feed");
    expect(publishedLabel(card(19, true))).toBe("19 anunțuri în feed");
    expect(publishedLabel(card(45, true))).toBe("45 de anunțuri în feed");
    expect(publishedLabel(card(107))).toBe("107 publicate");
    expect(publishedLabel(card(120))).toBe("120 de publicate");
    expect(publishedLabel(card(0, true))).toBe("fără publicări");
  });
});
