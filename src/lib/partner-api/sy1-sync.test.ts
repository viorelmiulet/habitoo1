// SY1 — sincronizarea Partner API: volum mare, reluare după întrerupere, agenție cu eroare, rulări simultane,
// rezultat identic cu cel dinainte și retragere livrată cât o agenție mare este în lucru.
// Numai date inventate: citirile vin dintr-o bază în memorie, iar coada și rezervarea rulează pe migrarea reală, local.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { inventedAgency, mergeTables, syncTestDb, testId, type SyncTestDb } from "./sync-test-db";
import { mapPartnerListing, stableJson, type ListingChange } from "./schema";
import { SANDBOX_AGENCY_ID } from "./sandbox";

const holder: { db: SyncTestDb | null } = { db: null };
vi.mock("@/integrations/supabase/client.server", () => ({ get supabaseAdmin() { return holder.db; } }));
vi.mock("@/lib/dynamic-feed-portals.server", () => ({ resolveIndexPortal: async (slug: string) => ({ slug }) }));
const { runPartnerSync, supabaseSyncDeps, syncPortalOrganization, isMassWithdrawal, SYNC_BUDGET_MS, SYNC_LEASE_SECONDS, SYNC_IMAGE_COLUMNS } = await import("./sync.server");

const PORTALS = ["p1", "p2"];
const MIGRATIONS = "drizzle/migrations";
const migration = readdirSync(MIGRATIONS).filter(name => /_sy1_partner_sync_(queue|queue_order|withdrawal_hold)\.sql$/.test(name)).sort().map(name => readFileSync(`${MIGRATIONS}/${name}`, "utf8")).join("\n");
let pg: PGlite;
type Event = { portal: string; type: string; id: string };
type Row = Record<string, unknown>;
const list = (values: string[]) => `{${values.join(",")}}`;
const scalar = async <T>(sql: string, params: unknown[] = []) => (await pg.query<{ v: T }>(sql, params)).rows[0]?.v as T;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE dynamic_feed_portals(slug text PRIMARY KEY, active boolean, integration_mode text);
    CREATE TABLE organizations(id uuid PRIMARY KEY, archived_at timestamptz);
    CREATE TABLE properties(id uuid PRIMARY KEY, organization_id uuid, title text);
    CREATE TABLE property_images(id uuid PRIMARY KEY, organization_id uuid);
    CREATE TABLE portal_publications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, portal_key text, enabled boolean);
    CREATE TABLE portal_connections(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, portal text, activated boolean);
    CREATE TABLE profiles(id uuid PRIMARY KEY, organization_id uuid);
    CREATE TABLE user_roles(user_id uuid, role text);
    CREATE TABLE notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, user_id uuid, type text, title text, body text, link text);`);
  await pg.exec(readFileSync(`${MIGRATIONS}/0251_partner_api_read_state.sql`, "utf8").replace(/--> statement-breakpoint/g, ""));
  await pg.exec(migration.replace(/--> statement-breakpoint/g, ""));
});
beforeEach(async () => {
  await pg.exec(`DELETE FROM partner_api_sync_queue; DELETE FROM partner_api_sync_progress; DELETE FROM partner_api_sync_withdrawal_holds; DELETE FROM notifications; DELETE FROM user_roles;
    DELETE FROM portal_connections; DELETE FROM portal_publications; DELETE FROM organizations; DELETE FROM dynamic_feed_portals; DELETE FROM partner_api_agency_state; DELETE FROM properties;
    UPDATE partner_api_sync_lease SET holder = NULL, expires_at = '-infinity';
    INSERT INTO dynamic_feed_portals VALUES ('p1', true, 'api'), ('p2', true, 'both'), ('vechi', false, 'api');`);
});

/** Baza în memorie pentru citiri, cu scrierile sincronizării reținute local și coada pe migrarea reală. */
async function world(agencies: { org: string; listings: number; photos?: number; seed: number }[], options: { latencyMs?: number; fail?: (table: string, filters: Row) => boolean } = {}) {
  const events: Event[] = []; const applied: { portal: string; listings: ListingChange[] }[] = [];
  const sets = agencies.map(a => inventedAgency(a.org, a.listings, a.photos ?? 2, PORTALS, a.seed));
  const tables = mergeTables(...sets, {
    dynamic_feed_portals: [{ slug: "p1", active: true, integration_mode: "api" }, { slug: "p2", active: true, integration_mode: "both" }, { slug: "vechi", active: false, integration_mode: "api" }],
    partner_api_listing_state: [], partner_api_agent_state: [], partner_api_agency_state: [], partner_api_development_state: [],
  });
  for (const a of agencies) {
    await pg.query("INSERT INTO organizations VALUES ($1, NULL)", [a.org]);
    for (const portal of PORTALS) {
      await pg.query("INSERT INTO portal_connections (organization_id, portal, activated) VALUES ($1, $2, true)", [a.org, portal]);
      // Mărimea din coadă vine din bifele pentru portalurile conectate prin API.
      await pg.query("INSERT INTO portal_publications (organization_id, portal_key, enabled) SELECT $1, $2, true FROM generate_series(1, $3::int)", [a.org, portal, a.listings]);
    }
  }
  await pg.exec("DELETE FROM partner_api_sync_queue");
  const call = (name: string, cast: string) => async (args: Row) => scalar<unknown>(`SELECT public.${name}(${cast}) AS v`, Object.values(args).map(v => Array.isArray(v) ? list(v as string[]) : v));
  const db = syncTestDb(tables, {
    ...options,
    rpc: {
      partner_api_sync_lease_acquire: call("partner_api_sync_lease_acquire", "$1::uuid, $2::int"),
      partner_api_sync_lease_renew: call("partner_api_sync_lease_renew", "$1::uuid, $2::int"),
      partner_api_sync_lease_release: call("partner_api_sync_lease_release", "$1::uuid"),
      partner_api_sync_stale_alert: call("partner_api_sync_stale_alert", "$1::int"),
      partner_api_sync_queue_due: call("partner_api_sync_queue_due", "$1::int, $2::uuid[]"),
      partner_api_sync_withdrawal_hold: call("partner_api_sync_withdrawal_hold", "$1::uuid, $2::text, $3::int"),
      partner_api_sync_queue_begin: call("partner_api_sync_queue_begin", "$1::uuid, $2::uuid, $3::int"),
      partner_api_sync_queue_mark: call("partner_api_sync_queue_mark", "$1::uuid, $2::text"),
      partner_api_sync_queue_fail: call("partner_api_sync_queue_fail", "$1::uuid"),
      partner_api_sync_queue_finish: call("partner_api_sync_queue_finish", "$1::uuid, $2::text[], $3::boolean"),
      partner_api_sync_queue_peek: async args => (await pg.query("SELECT * FROM public.partner_api_sync_queue_peek($1::int)", [args["_limit"]])).rows,
      partner_api_purge: () => null,
      partner_api_backfill_listing_extras: args => {
        let filled = 0;
        for (const item of args["_rows"] as { property_id: string; extras: unknown }[]) {
          const row = tables["partner_api_listing_state"]!.find(r => r["portal"] === args["_portal"] && r["property_id"] === item.property_id);
          if (row && row["extras"] == null) { row["extras"] = item.extras; filled++; }
        }
        return filled;
      },
      partner_api_apply_sync: args => {
        const portal = args["_portal"] as string; const listings = args["_listings"] as ListingChange[];
        applied.push({ portal, listings });
        for (const a of args["_agencies"] as { organization_id: string; active: boolean }[]) {
          tables["partner_api_agency_state"] = tables["partner_api_agency_state"]!.filter(r => !(r["portal"] === portal && r["organization_id"] === a.organization_id));
          tables["partner_api_agency_state"].push({ portal, organization_id: a.organization_id, active: a.active });
          events.push({ portal, type: a.active ? "agency.activated" : "agency.deactivated", id: a.organization_id });
        }
        for (const l of listings) {
          const state = tables["partner_api_listing_state"]!; const old = state.find(r => r["portal"] === portal && r["property_id"] === l.property_id);
          if (!l.visible && !old?.["visible"]) continue;
          if (old) Object.assign(old, l, { extras: l.extras ?? old["extras"] ?? null }); else state.push({ portal, ...l, extras: l.extras ?? null });
          events.push({ portal, type: l.visible ? "listing.upserted" : "listing.withdrawn", id: l.property_id });
        }
        for (const g of args["_agents"] as { agent_id: string; organization_id: string; content_hash: string | null; deleted: boolean }[]) {
          tables["partner_api_agent_state"] = tables["partner_api_agent_state"]!.filter(r => !(r["portal"] === portal && r["agent_id"] === g.agent_id));
          if (!g.deleted) tables["partner_api_agent_state"].push({ portal, agent_id: g.agent_id, organization_id: g.organization_id, content_hash: g.content_hash });
        }
        db.touch();
        return null;
      },
    },
  });
  holder.db = db;
  /** Perechile (portal:agenție) pornite, în ordine, și un ceas care înaintează cu `stepMs` la fiecare pereche. */
  const spied = (stepMs = 0, clock = { t: 0 }) => {
    const base = supabaseSyncDeps(db as never); const pairs: string[] = [];
    return { clock, pairs, deps: { ...base, agencyActive: async (portal: string, org: string) => { pairs.push(`${portal}:${org.slice(-4)}`); clock.t += stepMs; return base.agencyActive(portal, org); } } };
  };
  const queue = async () => (await pg.query<{ organization_id: string; done: string[]; attempts: number; version: string; cycle_version: string | null }>(
    "SELECT organization_id, done, attempts, version, cycle_version FROM partner_api_sync_queue ORDER BY organization_id")).rows;
  const expireLease = () => pg.exec("UPDATE partner_api_sync_lease SET expires_at = now() - interval '1 second'");
  const everyoneDueAgain = () => pg.exec("UPDATE partner_api_sync_progress SET last_complete_at = now() - interval '6 minutes'");
  return { db, tables, events, applied, spied, queue, expireLease, everyoneDueAgain };
}
const ORG = (n: number) => testId(1, n);
const short = (n: number) => ORG(n).slice(-4);

describe("SY1 — volum mare", () => {
  it("2.000 de anunțuri, 25.000 de fotografii și două portaluri se termină mult sub limită, cu fotografiile citite o singură dată", async () => {
    const w = await world([{ org: ORG(1), listings: 2000, photos: 12.5, seed: 1 }], { latencyMs: 2 });
    expect(w.tables["property_images"]).toHaveLength(25000);
    const started = Date.now();
    const first = await runPartnerSync("queue");
    const spent = Date.now() - started;
    expect(first).toMatchObject({ pairs: 2, failed: 0, finished: 1, left: 0, stopped: null });
    expect(spent).toBeLessThan(SYNC_BUDGET_MS);
    expect(SYNC_BUDGET_MS).toBeLessThan(SYNC_LEASE_SECONDS * 1000);
    expect(w.events.filter(e => e.type === "listing.upserted")).toHaveLength(4000);
    // Un singur set de citiri pentru ambele portaluri: 7 grupe de câte 300 de anunțuri.
    expect(w.db.stats.byTable["properties"]).toBeLessThanOrEqual(7 + 2 * 7);
    expect(w.db.stats.byTable["property_images"]).toBeLessThanOrEqual(7 * 9);
    expect(await w.queue()).toEqual([]);
    // A doua trecere, fără nicio modificare: niciun eveniment și nicio scriere.
    const before = { events: w.events.length, applied: w.applied.length, bytes: w.db.stats.bytes };
    await w.everyoneDueAgain();
    expect(await runPartnerSync("full")).toMatchObject({ pairs: 2, finished: 1, stopped: null });
    expect(w.events.length).toBe(before.events);
    expect(w.applied.length).toBe(before.applied);
    // Fotografiile vin doar cu coloanele folosite, iar starea veche fără conținutul anunțurilor: sub 30 MB pe rulare.
    expect(w.db.stats.bytes - before.bytes).toBeLessThan(30_000_000);
    expect(SYNC_IMAGE_COLUMNS.split(",")).not.toContain("storage_path");
  }, 120_000);
});

describe("SY1 — nicio cerere pierdută", () => {
  it("o rulare oprită la mijloc lasă agențiile în coadă, iar următoarea reia de la portalul rămas", async () => {
    const w = await world([{ org: ORG(1), listings: 3, seed: 1 }, { org: ORG(2), listings: 4, seed: 2 }, { org: ORG(3), listings: 5, seed: 3 }]);
    // Prima rulare este oprită brusc în timpul celei de-a patra perechi: nimic de după nu mai rulează, nici eliberarea rezervării.
    const one = w.spied(); let calls = 0;
    const dead = new Promise<never>(() => {});
    void runPartnerSync("queue", { deps: { ...one.deps, eligibleListings: async (portal, org) => (++calls === 4 ? dead : one.deps.eligibleListings(portal, org)) } });
    await vi.waitFor(() => expect(calls).toBe(4));
    const left = await w.queue();
    expect(left.map(r => [r.organization_id, r.done])).toEqual([[ORG(2), ["p1"]], [ORG(3), []]]);
    // Cât rezervarea celei oprite este încă valabilă, altă rulare nu pornește.
    expect(await runPartnerSync("queue")).toEqual({ skipped: "busy" });
    await w.expireLease();
    const two = w.spied();
    expect(await runPartnerSync("queue", { deps: two.deps })).toMatchObject({ pairs: 3, failed: 0, finished: 2, left: 0, stopped: null });
    // Portalul deja procesat al agenției întrerupte nu se mai reia; celelalte două agenții nu s-au pierdut.
    // Agenția în lucru la oprire trece la coadă, ca să nu le blocheze din nou pe celelalte.
    expect(two.pairs).toEqual([`p1:${short(3)}`, `p2:${short(3)}`, `p2:${short(2)}`]);
    expect(await w.queue()).toEqual([]);
    const upserts = w.events.filter(e => e.type === "listing.upserted");
    expect(upserts).toHaveLength(2 * (3 + 4 + 5));
    expect(new Set(upserts.map(e => `${e.portal}:${e.id}`)).size).toBe(upserts.length);
  });

  it("limita de timp oprește rularea între perechi, iar trecerea completă ajunge pe bucăți la fiecare agenție", async () => {
    const w = await world([1, 2, 3, 4, 5].map(n => ({ org: ORG(n), listings: n, seed: n })));
    const done = async () => scalar<number>("SELECT count(*)::int AS v FROM partner_api_sync_progress WHERE last_complete_at IS NOT NULL");
    const seen: number[] = [];
    for (let run = 0; run < 3; run++) {
      const s = w.spied(1000);
      const result = await runPartnerSync("full", { deps: s.deps, now: () => s.clock.t, budgetMs: 4000 });
      seen.push(await done());
      if (run < 2) expect(result.stopped).toBe("time"); else expect(result).toMatchObject({ stopped: null, left: 0 });
    }
    expect(seen).toEqual([2, 4, 5]);
    expect(await w.queue()).toEqual([]);
    expect(w.events.filter(e => e.type === "listing.upserted")).toHaveLength(2 * 15);
  });

  it("o modificare sosită în timpul lucrului nu se pierde: agenția rămâne în coadă pentru încă o trecere", async () => {
    const w = await world([{ org: ORG(1), listings: 2, seed: 1 }]);
    const s = w.spied(); let bumped = false;
    const deps = { ...s.deps, eligibleListings: async (portal: string, org: string) => {
      if (!bumped) { bumped = true; await pg.query("INSERT INTO properties VALUES ($1, $2, 'x')", [testId(9, 1), org]); }
      return s.deps.eligibleListings(portal, org);
    } };
    expect(await runPartnerSync("queue", { deps })).toMatchObject({ pairs: 2, finished: 1 });
    expect((await w.queue()).map(r => [r.organization_id, r.done, r.cycle_version])).toEqual([[ORG(1), [], null]]);
    expect(await runPartnerSync("queue")).toMatchObject({ pairs: 2, finished: 1 });
    expect(await w.queue()).toEqual([]);
  });
});

describe("SY1 — o agenție nu le blochează pe celelalte", () => {
  it("agenția cu eroare rămâne în coadă, celelalte se termină, iar la rularea următoare trece ultima", async () => {
    let broken = true;
    const w = await world([{ org: ORG(1), listings: 2, seed: 1 }, { org: ORG(2), listings: 3, seed: 2 }, { org: ORG(3), listings: 4, seed: 3 }],
      { fail: (table, filters) => broken && table === "properties" && filters["organization_id"] === ORG(1) && String(filters["publish_status"]) === "published" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await runPartnerSync("queue")).toMatchObject({ pairs: 4, failed: 2, finished: 2, stopped: null });
    expect((await w.queue()).map(r => [r.organization_id, r.done, r.attempts > 0])).toEqual([[ORG(1), [], true]]);
    expect(w.events.filter(e => e.type === "listing.upserted")).toHaveLength(2 * (3 + 4));
    // Jurnalul primește doar portalul și codul erorii.
    expect(warn.mock.calls.filter(c => c[0] === "partner_api_sync_pair_failed").every(c => c.length === 3 && !String(c[2]).includes(ORG(1)))).toBe(true);
    warn.mockRestore();
    await w.everyoneDueAgain();
    const s = w.spied();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await runPartnerSync("queue", { deps: s.deps });
    expect(s.pairs.at(-1)).toBe(`p2:${short(1)}`);
    expect(s.pairs.slice(0, 4).some(p => p.endsWith(short(1)))).toBe(false);
    broken = false;
    await w.expireLease();
    expect(await runPartnerSync("queue")).toMatchObject({ failed: 0 });
    vi.restoreAllMocks();
    expect(await w.queue()).toEqual([]);
    expect(w.events.filter(e => e.type === "listing.upserted")).toHaveLength(2 * (2 + 3 + 4));
  });

  it("agențiile mici trec primele, iar retragerea unui anunț ajunge ca listing.withdrawn cât agenția mare este în lucru", async () => {
    const w = await world([{ org: ORG(1), listings: 400, photos: 3, seed: 1 }, { org: ORG(2), listings: 3, seed: 2 }]);
    // Chiar de la prima rulare, fără nicio sincronizare anterioară, agenția mică trece înaintea celei mari.
    const first = w.spied();
    expect(await runPartnerSync("queue", { deps: first.deps })).toMatchObject({ finished: 2 });
    expect(first.pairs).toEqual([`p1:${short(2)}`, `p2:${short(2)}`, `p1:${short(1)}`, `p2:${short(1)}`]);
    const before = w.events.length;
    // Ambele agenții primesc o cerere; agentul debifează un anunț al agenției mici.
    await pg.query("SELECT partner_api_enqueue_sync($1::uuid[])", [list([ORG(1), ORG(2)])]);
    const withdrawn = w.tables["portal_publications"]!.find(r => r["organization_id"] === ORG(2) && r["portal_key"] === "p1")!;
    withdrawn["enabled"] = false; w.db.touch();
    // Rularea are timp doar pentru trei perechi: agenția mare rămâne în lucru, cu un portal procesat.
    const s = w.spied(1000);
    expect(await runPartnerSync("queue", { deps: s.deps, now: () => s.clock.t, budgetMs: 3000 })).toMatchObject({ stopped: "time", finished: 1 });
    expect(s.pairs).toEqual([`p1:${short(2)}`, `p2:${short(2)}`, `p1:${short(1)}`]);
    expect(w.events.slice(before)).toEqual([{ portal: "p1", type: "listing.withdrawn", id: withdrawn["property_id"] }]);
    expect((await w.queue()).map(r => [r.organization_id, r.done])).toEqual([[ORG(1), ["p1"]]]);
    // Agenția mare continuă de unde a rămas și nu produce niciun eveniment pentru anunțuri neschimbate.
    const next = w.spied();
    expect(await runPartnerSync("queue", { deps: next.deps })).toMatchObject({ pairs: 1, finished: 1, left: 0 });
    expect(next.pairs).toEqual([`p2:${short(1)}`]);
    expect(w.events.length).toBe(before + 1);
  }, 60_000);
});

describe("SY1 — rulări simultane", () => {
  it("două rulări în același timp: una lucrează, cealaltă se retrage, fără evenimente duble", async () => {
    const w = await world([{ org: ORG(1), listings: 6, seed: 1 }, { org: ORG(2), listings: 4, seed: 2 }]);
    // Prima rulare este ținută în mijlocul lucrului cât pornește a doua.
    const s = w.spied(); let open!: () => void; const gate = new Promise<void>(resolve => { open = resolve; }); let reached = false;
    const running = runPartnerSync("queue", { deps: { ...s.deps, eligibleListings: async (portal, org) => { reached = true; await gate; return s.deps.eligibleListings(portal, org); } } });
    await vi.waitFor(() => expect(reached).toBe(true));
    expect(await runPartnerSync("full")).toEqual({ skipped: "busy" });
    expect(await runPartnerSync("queue")).toEqual({ skipped: "busy" });
    open();
    expect(await running).toMatchObject({ pairs: 4, failed: 0, finished: 2, stopped: null });
    const upserts = w.events.filter(e => e.type === "listing.upserted");
    expect(upserts).toHaveLength(2 * 10);
    expect(new Set(upserts.map(e => `${e.portal}:${e.id}`)).size).toBe(20);
  });

  it("o rulare care și-a pierdut rezervarea nu mai scrie nimic și lasă agenția în coadă", async () => {
    const w = await world([{ org: ORG(1), listings: 3, seed: 1 }]);
    const s = w.spied(); const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const deps = { ...s.deps, eligibleListings: async (portal: string, org: string) => {
      await pg.exec(`UPDATE partner_api_sync_lease SET holder = '${testId(7, 7)}', expires_at = now() + interval '50 seconds'`);
      return s.deps.eligibleListings(portal, org);
    } };
    expect(await runPartnerSync("queue", { deps })).toMatchObject({ stopped: "lease", pairs: 0 });
    warn.mockRestore();
    expect(w.applied).toEqual([]);
    expect((await w.queue()).map(r => r.organization_id)).toEqual([ORG(1)]);
    // Rezervarea celeilalte rulări nu a fost eliberată de cea oprită.
    expect(await scalar<string>("SELECT holder::text AS v FROM partner_api_sync_lease")).toBe(testId(7, 7));
  });
});

describe("SY1 — rezultat identic cu cel dinainte", () => {
  it("aceleași anunțuri, în aceeași ordine și cu aceleași amprente ca la citirea veche, pentru fiecare portal", async () => {
    const w = await world([{ org: ORG(1), listings: 650, photos: 4, seed: 1 }]);
    const t = w.tables;
    // Cazuri amestecate: anunț nepublicat, șters, fotografie confidențială sau nebifată, ordine schimbată, text propriu pe un portal.
    t["properties"]![3]!["publish_status"] = "draft"; t["properties"]![4]!["deleted_at"] = "2026-01-03T00:00:00Z"; t["properties"]![5]!["status"] = "sold";
    t["property_images"]![1]!["is_confidential"] = true; t["property_images"]![6]!["include_in_publish"] = false;
    t["property_images"]![9]!["position"] = 0; t["property_images"]![8]!["is_primary"] = false; t["property_images"]![10]!["is_floor_plan"] = true;
    t["portal_publications"] = t["portal_publications"]!.filter(r => !(r["portal_key"] === "p2" && parseInt(String(r["property_id"]).slice(-3), 16) % 5 === 0));
    t["property_portal_texts"] = [{ organization_id: ORG(1), property_id: t["properties"]![0]!["id"], portal_key: "p1", title: "Titlu doar pentru p1", description: null, enabled: true }];
    w.db.touch();
    const { selectedPropertyIdsForPortal } = await import("@/lib/site-feed/selection.server");
    const { FEED_PUBLIC_STATUSES, isPropertyFeedEligible } = await import("@/lib/site-feed/mapper");
    const { hydratePropertyPortalTexts } = await import("@/lib/property-portal-texts.server");
    const { digest } = await import("./core.server");
    const deps = supabaseSyncDeps(w.db as never);
    for (const portal of PORTALS) {
      // Citirea de dinainte de SY1: rânduri întregi, grupe de 300, fotografiile filtrate pentru fiecare anunț.
      const ids = await selectedPropertyIdsForPortal(ORG(1), portal); const rows: Row[] = []; const images: Row[] = [];
      for (let i = 0; i < ids.length; i += 300) {
        const chunk = new Set(ids.slice(i, i + 300)); const byId = (a: Row, b: Row) => String(a["id"]) < String(b["id"]) ? -1 : 1;
        rows.push(...t["properties"]!.filter(r => chunk.has(r["id"] as string) && r["publish_status"] === "published" && r["deleted_at"] == null && (FEED_PUBLIC_STATUSES as readonly string[]).includes(r["status"] as string)).sort(byId));
        images.push(...t["property_images"]!.filter(r => chunk.has(r["property_id"] as string) && r["include_in_publish"] === true && r["is_confidential"] === false).sort(byId));
      }
      const eligible = await hydratePropertyPortalTexts(w.db as never, ORG(1), portal, (rows as never[]).filter(isPropertyFeedEligible));
      const expected = eligible.map(row => mapPartnerListing(row, images.filter(img => img["property_id"] === (row as Row)["id"]) as never));
      const actual = await deps.eligibleListings(portal, ORG(1));
      expect(actual.length).toBeGreaterThan(500);
      expect(actual.map(l => digest(stableJson(l)))).toEqual(expected.map(l => digest(stableJson(l))));
      expect(stableJson(actual)).toBe(stableJson(expected));
    }
    expect(stableJson(await deps.eligibleListings("p1", ORG(1)))).toContain("Titlu doar pentru p1");
    expect(stableJson(await deps.eligibleListings("p2", ORG(1)))).not.toContain("Titlu doar pentru p1");
  }, 60_000);

  it("retragerea construită din starea redusă are aceeași amprentă ca cea construită din conținutul întreg", async () => {
    const w = await world([{ org: ORG(1), listings: 2, seed: 1 }]);
    await runPartnerSync("queue");
    const gone = w.tables["properties"]![0]!["id"] as string;
    const full = w.tables["partner_api_listing_state"]!.find(r => r["portal"] === "p1" && r["property_id"] === gone)!;
    const { withdrawnTombstone } = await import("./schema"); const { digest } = await import("./core.server");
    const expected = digest(stableJson(withdrawnTombstone(full["payload"] as never)));
    w.tables["portal_publications"]!.find(r => r["property_id"] === gone && r["portal_key"] === "p1")!["enabled"] = false; w.db.touch();
    await syncPortalOrganization("p1", ORG(1), supabaseSyncDeps(w.db as never));
    const change = w.applied.at(-1)!.listings;
    expect(change).toHaveLength(1);
    expect(change[0]).toMatchObject({ property_id: gone, visible: false, content_hash: expected });
    expect(stableJson(change[0]!.payload)).toBe(stableJson(withdrawnTombstone(full["payload"] as never)));
  });
});

describe("SY1 — retragerile în masă nu pleacă dintr-o singură citire", () => {
  it("regula: cel puțin 20 de retrageri care sunt cel puțin jumătate din anunțurile vizibile", () => {
    expect(isMassWithdrawal(19, 19)).toBe(false);
    expect(isMassWithdrawal(20, 40)).toBe(true);
    expect(isMassWithdrawal(20, 41)).toBe(false);
    expect(isMassWithdrawal(600, 2000)).toBe(false);
    expect(isMassWithdrawal(2000, 2000)).toBe(true);
  });

  it("o citire care întoarce dintr-odată zero anunțuri nu retrage nimic; la citirea bună următoare nu apare niciun eveniment", async () => {
    const w = await world([{ org: ORG(1), listings: 30, seed: 1 }]);
    await runPartnerSync("queue");
    const before = w.events.length; const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const pubs = w.tables["portal_publications"]!;
    // Citire greșită: selecția vine goală pentru ambele portaluri.
    w.tables["portal_publications"] = []; w.db.touch();
    await pg.query("SELECT partner_api_enqueue_sync($1::uuid[])", [list([ORG(1)])]);
    expect(await runPartnerSync("queue")).toMatchObject({ pairs: 2, failed: 0, finished: 1 });
    expect(w.events.length).toBe(before);
    expect(w.tables["partner_api_listing_state"]!.filter(r => r["visible"])).toHaveLength(60);
    expect(await scalar<number>("SELECT count(*)::int AS v FROM partner_api_sync_withdrawal_holds")).toBe(2);
    // Jurnalul primește doar numere.
    const held = warn.mock.calls.filter(c => c[0] === "partner_api_sync_mass_withdrawal_held");
    expect(held.map(c => c.slice(1))).toEqual([["p1", 30, 30, 0, 0, 0, 0], ["p2", 30, 30, 0, 0, 0, 0]]);
    warn.mockRestore();
    // Citirea revine la normal: nimic de trimis.
    w.tables["portal_publications"] = pubs; w.db.touch();
    await pg.query("SELECT partner_api_enqueue_sync($1::uuid[])", [list([ORG(1)])]);
    await runPartnerSync("queue");
    expect(w.events.length).toBe(before);
    expect(w.applied.at(-1)!.listings.every(l => l.visible)).toBe(true);
  });

  it("o debifare reală a tuturor anunțurilor pleacă după ce este calculată la fel timp de zece minute", async () => {
    const w = await world([{ org: ORG(1), listings: 25, seed: 1 }]);
    await runPartnerSync("queue");
    const before = w.events.length; vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const row of w.tables["portal_publications"]!) if (row["portal_key"] === "p1") row["enabled"] = false;
    w.db.touch();
    const pass = async () => { await pg.query("SELECT partner_api_enqueue_sync($1::uuid[])", [list([ORG(1)])]); await runPartnerSync("queue"); return w.events.length - before; };
    expect(await pass()).toBe(0);
    await pg.exec("UPDATE partner_api_sync_withdrawal_holds SET first_seen_at = now() - interval '6 minutes', seen_at = now() - interval '5 minutes'");
    expect(await pass()).toBe(0);
    // O pauză mai lungă între două citiri reia așteptarea de la capăt.
    await pg.exec("UPDATE partner_api_sync_withdrawal_holds SET first_seen_at = now() - interval '30 minutes', seen_at = now() - interval '8 minutes'");
    expect(await pass()).toBe(0);
    await pg.exec("UPDATE partner_api_sync_withdrawal_holds SET first_seen_at = now() - interval '11 minutes', seen_at = now() - interval '5 minutes'");
    expect(await pass()).toBe(25);
    vi.restoreAllMocks();
    expect(w.events.slice(before).every(e => e.portal === "p1" && e.type === "listing.withdrawn")).toBe(true);
    expect(await scalar<number>("SELECT count(*)::int AS v FROM partner_api_sync_withdrawal_holds")).toBe(0);
  });
});

describe("SY1 — coada, avertismentul și drepturile din migrare", () => {
  it("agenția de test nu se sincronizează și nu rămâne în coadă", async () => {
    await world([{ org: ORG(1), listings: 1, seed: 1 }]);
    await pg.query("SELECT partner_api_enqueue_sync($1::uuid[])", [list([SANDBOX_AGENCY_ID])]);
    expect(await runPartnerSync("queue")).toMatchObject({ pairs: 2, finished: 1, left: 0 });
    expect(await scalar<number>("SELECT count(*)::int AS v FROM partner_api_sync_queue")).toBe(0);
    expect(await scalar<number>("SELECT count(*)::int AS v FROM partner_api_sync_progress WHERE organization_id = $1", [SANDBOX_AGENCY_ID])).toBe(0);
  });

  it("agenția iese din coadă numai cu toate portalurile procesate", async () => {
    await pg.query("SELECT partner_api_enqueue_sync($1::uuid[])", [list([ORG(1)])]);
    await pg.query("SELECT * FROM partner_api_sync_queue_peek(10)");
    await pg.query("SELECT partner_api_sync_queue_mark($1, 'p1')", [ORG(1)]);
    expect(await scalar<string>("SELECT partner_api_sync_queue_finish($1, '{p1,p2}') AS v", [ORG(1)])).toBe("pending");
    await pg.query("SELECT partner_api_sync_queue_mark($1, 'p2')", [ORG(1)]);
    await pg.query("SELECT partner_api_sync_queue_mark($1, 'p2')", [ORG(1)]);
    expect(await scalar<string[]>("SELECT done AS v FROM partner_api_sync_queue")).toEqual(["p1", "p2"]);
    expect(await scalar<string>("SELECT partner_api_sync_queue_finish($1, '{p1,p2}') AS v", [ORG(1)])).toBe("done");
    expect(await scalar<string>("SELECT partner_api_sync_queue_finish($1, '{p1,p2}') AS v", [ORG(1)])).toBe("missing");
  });

  it("un singur avertisment per incident, doar cu numărul de agenții, șters de sincronizarea completă", async () => {
    const admins = [testId(5, 1), testId(5, 2)];
    for (const id of admins) await pg.query("INSERT INTO user_roles VALUES ($1, 'superadmin')", [id]);
    await pg.query("INSERT INTO user_roles VALUES ($1, 'agency_admin')", [testId(5, 3)]);
    for (const n of [1, 2, 3]) {
      await pg.query("INSERT INTO organizations VALUES ($1, $2)", [ORG(n), n === 3 ? "2026-01-01" : null]);
      await pg.query("INSERT INTO portal_connections (organization_id, portal, activated) VALUES ($1, 'p1', $2)", [ORG(n), n !== 2]);
      await pg.query("INSERT INTO partner_api_sync_progress (organization_id, first_seen_at, last_complete_at) VALUES ($1, now() - interval '3 hours', now() - interval '61 minutes')", [ORG(n)]);
    }
    await pg.query("INSERT INTO organizations VALUES ($1, NULL)", [ORG(4)]);
    await pg.query("INSERT INTO portal_connections (organization_id, portal, activated) VALUES ($1, 'p2', true)", [ORG(4)]);
    await pg.query("INSERT INTO partner_api_sync_progress (organization_id, last_complete_at) VALUES ($1, now() - interval '59 minutes')", [ORG(4)]);
    // Doar agenția activă, nearhivată și rămasă în urmă contează: cea neactivată și cea arhivată nu.
    expect(await scalar<number>("SELECT partner_api_sync_stale_alert(60) AS v")).toBe(1);
    expect(await scalar<number>("SELECT partner_api_sync_stale_alert(60) AS v")).toBe(0);
    const sent = (await pg.query<{ user_id: string; type: string; title: string; body: string; link: string; organization_id: string | null }>("SELECT * FROM notifications ORDER BY user_id")).rows;
    expect(sent.map(n => n.user_id)).toEqual(admins);
    expect(sent[0]).toMatchObject({ type: "warning", organization_id: null, title: "Sincronizarea Partner API a rămas în urmă", link: "/superadmin/portaluri-api" });
    expect(sent[0]!.body).toBe("O agenție activă nu a fost sincronizată complet de peste 60 de minute. Portalurile conectate prin Partner API pot primi date vechi până la următoarea sincronizare reușită.");
    expect(sent[0]!.body).not.toContain(ORG(1));
    // Sincronizarea completă închide incidentul; o nouă rămânere în urmă dă un avertisment nou.
    await pg.query("SELECT partner_api_enqueue_sync($1::uuid[])", [list([ORG(1)])]);
    await pg.query("SELECT * FROM partner_api_sync_queue_peek(10)");
    expect(await scalar<string>("SELECT partner_api_sync_queue_finish($1, '{}') AS v", [ORG(1)])).toBe("done");
    expect(await scalar<boolean>("SELECT alerted_at IS NULL AS v FROM partner_api_sync_progress WHERE organization_id = $1", [ORG(1)])).toBe(true);
    await pg.query("UPDATE partner_api_sync_progress SET last_complete_at = now() - interval '2 hours' WHERE organization_id IN ($1, $2)", [ORG(1), ORG(4)]);
    expect(await scalar<number>("SELECT partner_api_sync_stale_alert(60) AS v")).toBe(2);
    expect(await scalar<string>("SELECT body AS v FROM notifications ORDER BY id DESC LIMIT 1 OFFSET 0")).toMatch(/agenți/);
    expect(await scalar<number>("SELECT count(*)::int AS v FROM notifications WHERE body LIKE '2 agenții active nu au fost sincronizate complet%'")).toBe(2);
  });

  it("funcțiile și tabelul de progres sunt numai pentru server", async () => {
    for (const fn of ["partner_api_sync_queue_due(integer, uuid[])", "partner_api_sync_queue_peek(integer)", "partner_api_sync_queue_mark(uuid, text)", "partner_api_sync_queue_fail(uuid)",
      "partner_api_sync_queue_finish(uuid, text[], boolean)", "partner_api_sync_queue_begin(uuid, uuid, integer)", "partner_api_sync_lease_renew(uuid, integer)", "partner_api_sync_stale_alert(integer)", "partner_api_enqueue_sync(uuid[])"]) {
      for (const role of ["anon", "authenticated"]) expect(await scalar<boolean>(`SELECT has_function_privilege('${role}', 'public.${fn}', 'EXECUTE') AS v`)).toBe(false);
      expect(await scalar<boolean>(`SELECT has_function_privilege('service_role', 'public.${fn}', 'EXECUTE') AS v`)).toBe(true);
    }
    for (const table of ["partner_api_sync_progress", "partner_api_sync_withdrawal_holds"]) {
      for (const role of ["anon", "authenticated"]) expect(await scalar<boolean>(`SELECT has_table_privilege('${role}', 'public.${table}', 'SELECT') AS v`)).toBe(false);
      expect(await scalar<boolean>(`SELECT relrowsecurity AS v FROM pg_class WHERE relname = '${table}'`)).toBe(true);
    }
    expect(await scalar<boolean>("SELECT relrowsecurity AS v FROM pg_class WHERE relname = 'partner_api_sync_progress'")).toBe(true);
    expect(migration).toMatch(/FROM PUBLIC, anon, authenticated/);
    expect(migration).not.toMatch(/\b(DROP|TRUNCATE)\b/);
  });
});

describe("TVA FINAL — trecerea treptată a `vat_included` false → true", () => {
  it("pornirea se fixează o singură dată, nimic nu pleacă în primele 15 minute, apoi câteva anunțuri pe trecere, fără nicio retragere", async () => {
    const { vatRolloutStart } = await import("./sync.server");
    const N = 120; const MIN = 60_000; const T0 = Date.parse("2027-01-02T08:00:00.000Z");
    const w = await world([{ org: ORG(1), listings: N, photos: 0, seed: 1 }]);
    // Identificatori împrăștiați uniform, ca în baza reală; anunțurile sunt vechi și aveau `false` pus implicit.
    const ids = new Map<string, string>();
    w.tables["properties"]!.forEach((row, i) => {
      const id = `${Math.floor((i + 0.5) * (0x1_0000_0000 / N)).toString(16).padStart(8, "0")}-0000-4000-8000-${String(i).padStart(12, "0")}`;
      ids.set(row["id"] as string, id);
      Object.assign(row, { id, vat_included: false, price_plus_vat: false, created_at: "2026-11-01T10:00:00Z" });
    });
    for (const row of w.tables["portal_publications"]!) row["property_id"] = ids.get(row["property_id"] as string);
    const rows = w.tables["properties"]!;
    const pressed = rows.slice(0, 5).map(row => { row["price_plus_vat"] = true; return row["id"] as string; });
    const alreadyTrue = rows.slice(5, 10).map(row => { row["vat_included"] = true; return row["id"] as string; });
    w.tables["platform_settings"] = [];
    w.db.touch();
    const clock = { t: T0 };
    const depsNow = () => supabaseSyncDeps(w.db as never, { vatRolloutStart: () => vatRolloutStart(w.db as never, new Date(clock.t)), now: () => clock.t });
    const vatOf = (portal: string) => new Map(w.tables["partner_api_listing_state"]!.filter(r => r["portal"] === portal)
      .map(r => [r["property_id"] as string, (r["payload"] as { offers: { vat_included: boolean }[] }).offers[0]!.vat_included]));

    // Prima sincronizare: portalul primește ce avea — `false` la cele vechi, `true` la cele care îl aveau deja.
    expect(await runPartnerSync("queue", { deps: depsNow() })).toMatchObject({ pairs: 2, failed: 0, finished: 1 });
    expect(w.tables["platform_settings"]).toEqual([{ key: "vat_included_rollout", value: { at: new Date(T0).toISOString() } }]);
    for (const portal of PORTALS) {
      const vat = vatOf(portal);
      expect(vat.size).toBe(N);
      expect([...vat.values()].filter(Boolean)).toHaveLength(5);
      for (const id of alreadyTrue) expect(vat.get(id)).toBe(true);
      for (const id of pressed) expect(vat.get(id)).toBe(false);
    }
    const initial = w.events.length;
    const perPass: number[] = [];
    for (clock.t = T0 + 5 * MIN; clock.t <= T0 + 140 * MIN; clock.t += 5 * MIN) {
      const before = w.events.length; const appliedBefore = w.applied.length;
      await w.everyoneDueAgain();
      expect(await runPartnerSync("full", { deps: depsNow() })).toMatchObject({ failed: 0, stopped: null });
      const changes = w.applied.slice(appliedBefore).flatMap(batch => batch.listings);
      // Numai actualizări de anunțuri vizibile, fiecare cu `true`; niciodată o retragere și niciodată un anunț cu „+ TVA”.
      expect(changes.every(change => change.visible && change.payload.offers[0]!.vat_included === true && !pressed.includes(change.property_id))).toBe(true);
      perPass.push(w.events.length - before);
      if (clock.t < T0 + 15 * MIN) expect(w.events.length).toBe(initial);
      // 110 anunțuri pe portal în 120 de minute: cel mult 5 pe portal la o trecere de 5 minute.
      expect(w.events.length - before).toBeLessThanOrEqual(2 * 5);
    }
    expect(w.events.filter(event => event.type === "listing.withdrawn")).toHaveLength(0);
    expect(w.events.length - initial).toBe(2 * (N - 10));
    expect(perPass.filter(count => count > 0).length).toBeGreaterThanOrEqual(20);
    for (const portal of PORTALS) {
      const vat = vatOf(portal);
      expect([...vat.values()].filter(value => !value)).toHaveLength(5);
      for (const id of pressed) expect(vat.get(id)).toBe(false);
    }
    // Pornirea a rămas cea de la prima rulare, deși au trecut peste două ore.
    expect(await vatRolloutStart(w.db as never, new Date(clock.t))).toBe(new Date(T0).toISOString());
    expect(w.tables["platform_settings"]).toHaveLength(1);
    // O trecere în plus, după încheiere: niciun eveniment.
    const end = w.events.length;
    await w.everyoneDueAgain();
    await runPartnerSync("full", { deps: depsNow() });
    expect(w.events.length).toBe(end);
  }, 120_000);
});
