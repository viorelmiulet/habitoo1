/**
 * AC3 — citirea cardului „Proprietari noi în zona ta” pe migrarea reală, într-o bază locală (PGlite): ordinea,
 * completarea din ultimele 7 zile, scăderea de preț, zona, numărul din 24 de ore și lipsa datelor de contact.
 * Numai date inventate.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

let db: PGlite;
const USER = "00000000-0000-4000-8000-000000000009";
const NOW = "2027-01-01T09:00:00Z";
const BUC = [{ kind: "city", county: "bucuresti", city: "bucuresti", zone: "" }];
const CLUJ = [{ kind: "city", county: "cluj", city: "cluj-napoca", zone: "" }];
const TITAN = [{ kind: "neighborhood", county: "bucuresti", city: "bucuresti", zone: "sector 3", neighborhood: "titan" }];
type Item = { id: string; drop_amount: number | null; drop_currency: string | null; first_seen_at: string } & Record<string, unknown>;
type Result = { count24: number; items: Item[] };
const ids: Record<string, string> = {};
const ago = (hours: number) => new Date(new Date(NOW).getTime() - hours * 3_600_000).toISOString();

async function read(places: unknown, uid: string | null = USER, limit = 3): Promise<Result> {
  await db.exec(uid ? `reset role; set test.uid='${uid}'; set role authenticated;` : "reset role; set test.uid='';");
  try {
    const out = await db.query<{ r: Result }>("select public.home_new_owner_listings($1::jsonb, $2::timestamptz, $3) as r", [JSON.stringify(places), NOW, limit]);
    return out.rows[0]!.r;
  } finally { await db.exec("reset role; set test.uid='';"); }
}
const names = (result: Result) => result.items.map((item) => Object.keys(ids).find((key) => ids[key] === item.id));

async function listing(name: string, hoursAgo: number, over: { county?: string; city?: string; zone?: string; hood?: string } = {}) {
  const r = await db.query<{ id: string }>(
    `insert into listings (source, external_id, is_owner, first_seen_at, county_key, city_key, zone_key, neighborhood_key, city, county, property_type, transaction_type, rooms, price, currency, surface, images, phone, title, description)
     values ('olx', $1, true, $2, $3, $4, $5, $6, 'Oraș', 'Județ', 'apartament', 'Vânzare', 2, 85000, 'EUR', 54, array['https://exemplu.test/'||$1||'.jpg'], '0722000111', 'Proprietar Ion Popescu vinde', 'Sunați la 0722000111') returning id`,
    [name, ago(hoursAgo), over.county ?? "bucuresti", over.city ?? "bucuresti", over.zone ?? null, over.hood ?? null]);
  ids[name] = r.rows[0]!.id;
}
async function market(name: string, status = "active", isPrivate = true) {
  const r = await db.query<{ id: string }>("insert into market_listings (source, source_listing_id, status, is_private) values ('olx', $1, $2, $3) returning id", [name, status, isPrivate]);
  return r.rows[0]!.id;
}
const snapshot = (marketId: string, hoursAgo: number, previous: number, price: number) =>
  db.query("insert into market_listing_snapshots (market_listing_id, change_type, previous_price, price, currency, captured_at) values ($1, 'price', $2, $3, 'EUR', $4)", [marketId, previous, price, ago(hoursAgo)]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
create role authenticated; create role service_role; create role anon; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated;
create table public.listings (id uuid primary key default gen_random_uuid(), source text, external_id text, is_owner boolean, first_seen_at timestamptz,
 county_key text, city_key text, zone_key text, neighborhood_key text, city text, zone text, neighborhood text, county text, property_type text,
 transaction_type text, rooms integer, price numeric, currency text, surface numeric, images text[], phone text, title text, description text, unique (source, external_id));
create table public.market_listings (id uuid primary key default gen_random_uuid(), source text, source_listing_id text, status text, is_private boolean, unique (source, source_listing_id));
create table public.market_listing_snapshots (id uuid primary key default gen_random_uuid(), market_listing_id uuid, price numeric, previous_price numeric, currency text, change_type text, captured_at timestamptz);
grant select on public.listings, public.market_listings, public.market_listing_snapshots to authenticated;`);
  // Filtrul de zonă al modulului, exact cum este în migrarea lui.
  const places = readFileSync("drizzle/migrations/0378_owner_listings_place_tree.sql", "utf8");
  const start = places.indexOf("CREATE OR REPLACE FUNCTION public.owner_listings_place_clause");
  await db.exec(places.slice(start, places.indexOf("END $$;", start) + "END $$;".length));
  const file = readdirSync("drizzle/migrations").find((name) => name.endsWith("_ac3_home_new_owner_listings.sql"));
  await db.exec(readFileSync(`drizzle/migrations/${file}`, "utf8").replaceAll("--> statement-breakpoint", ""));

  await listing("a-nou-30min", 0.5, { zone: "sector 3", hood: "titan" });
  await listing("b-nou-5h", 5);
  await listing("c-nou-3zile", 72);
  await listing("d-ieftinit-2h", 20 * 24);
  await listing("e-cluj-10min", 10 / 60, { county: "cluj", city: "cluj-napoca" });
  await listing("f-inactiv-1h", 1);
  await listing("g-ieftinit-vechi", 30 * 24);
  await listing("h-scumpit-apoi", 15 * 24);
  await listing("i-vechi", 9 * 24);
  await snapshot(await market("d-ieftinit-2h"), 2, 91000, 85000);
  await market("f-inactiv-1h", "inactive");
  await snapshot(await market("g-ieftinit-vechi"), 10 * 24, 90000, 80000);
  const h = await market("h-scumpit-apoi");
  await snapshot(h, 72, 90000, 80000);
  await snapshot(h, 24, 80000, 88000);
  // Un anunț care nu este de la proprietar nu intră niciodată.
  await db.query("insert into listings (source, external_id, is_owner, first_seen_at, county_key, city_key) values ('olx', 'agentie', false, $1, 'bucuresti', 'bucuresti')", [ago(0.1)]);
}, 120_000);
afterAll(async () => db.close());

describe("AC3 — citirea cardului în baza de date", () => {
  it("cele mai noi întâi: apărute și ieftinite, amestecate după moment", async () => {
    const result = await read(BUC);
    expect(names(result)).toEqual(["a-nou-30min", "d-ieftinit-2h", "b-nou-5h"]);
    expect(result.count24).toBe(2);
  });
  it("scăderea de preț vine cu suma și moneda; anunțul nou nu are scădere", async () => {
    const result = await read(BUC);
    expect(result.items[1]).toMatchObject({ drop_amount: 6000, drop_currency: "EUR" });
    expect(result.items[0]?.drop_amount).toBeNull();
  });
  it("când în 24 de ore nu sunt destule, se completează din ultimele 7 zile", async () => {
    await db.query("update listings set first_seen_at = $1 where external_id = 'b-nou-5h'", [ago(8 * 24)]);
    try {
      const result = await read(BUC);
      expect(names(result)).toEqual(["a-nou-30min", "d-ieftinit-2h", "c-nou-3zile"]);
      expect(result.count24).toBe(1);
    } finally { await db.query("update listings set first_seen_at = $1 where external_id = 'b-nou-5h'", [ago(5)]); }
  });
  it("nu intră: anunțul inactiv, scăderea mai veche de 7 zile, prețul crescut la loc, anunțul vechi și cel de agenție", async () => {
    const all = names(await read(BUC, USER, 10));
    expect(all).toEqual(["a-nou-30min", "d-ieftinit-2h", "b-nou-5h", "c-nou-3zile"]);
  });
  it("zona aleasă restrânge lista și numărul", async () => {
    const cluj = await read(CLUJ);
    expect(names(cluj)).toEqual(["e-cluj-10min"]);
    expect(cluj.count24).toBe(1);
    const titan = await read(TITAN);
    expect(names(titan)).toEqual(["a-nou-30min"]);
    expect(titan.count24).toBe(1);
    expect(await read([])).toEqual({ count24: 0, items: [] });
  });
  it("răspunsul nu conține telefon, nume, titlu sau descriere", async () => {
    const text = JSON.stringify(await read(BUC, USER, 10));
    for (const secret of ["0722000111", "Ion Popescu", "phone", "title", "description"]) expect(text).not.toContain(secret);
    expect(Object.keys((await read(BUC)).items[0]!).sort()).toEqual(["city", "county", "currency", "drop_amount", "drop_currency", "event_at", "first_seen_at", "id", "image", "neighborhood", "price", "property_type", "rooms", "surface", "transaction_type", "zone"]);
  });
  it("fără utilizator conectat nu se întoarce nimic", async () => {
    expect(await read(BUC, null)).toEqual({ count24: 0, items: [] });
  });
  it("citirea este limitată: cel mult 10 rânduri, oricât s-ar cere", async () => {
    expect((await read(BUC, USER, 500)).items.length).toBeLessThanOrEqual(10);
    const plan = await db.query<{ "QUERY PLAN": string }>("explain select id from listings where is_owner and first_seen_at >= now() - interval '7 days' order by first_seen_at desc, id limit 3");
    expect((await db.query("select 1 from pg_indexes where indexname in ('listings_owner_first_seen_idx', 'market_listing_snapshots_price_drop_idx')")).rows).toHaveLength(2);
    expect(plan.rows.length).toBeGreaterThan(0);
  });
});
