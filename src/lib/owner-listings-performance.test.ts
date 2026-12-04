import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { interleaveNewest } from "./private-listings";
import { buildSearchPlaces, legacyPlaceChoices, placeMatches, type PlaceChoice } from "./search-places";
import { buildListingFacets, type GeographyRow } from "./private-listing-geography";

vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const b = { middleware: () => b, inputValidator: () => b, handler: (h: unknown) => h }; return b;
} }));
vi.mock("@/lib/org-access", () => ({ requireActiveOrgAuth: {} }));
import { getOwnerListings, getOwnerListingFacets, privateListingsFiltersSchema } from "./listings.functions";

let db: PGlite;
type Row = GeographyRow & { id: string; source: string; first_seen_at: string | null; is_owner: boolean; price: number; rooms: number; surface: number; title: string; floor_num: number; year_built: number | null; transaction_type: string };
type Page = { total: number; newToday: number; items: Row[] };
const rows: Row[] = Array.from({ length: 256 }, (_, i) => ({
  id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
  source: ["storia", "romimo", "olx", "imoradar", "imobiliare", "anuntul", "homezz", "unknown-a", "unknown-b", "unknown-c"][i % 10] ?? "storia",
  first_seen_at: i === 95 ? null : `2026-11-${i % 3 === 0 ? "27" : "28"}T${String(i % 6 + 8).padStart(2, "0")}:00:00Z`,
  is_owner: i % 11 !== 0, county: i % 4 === 0 ? "Ilfov" : "București", city: i % 4 === 0 ? "Chiajna" : "București",
  zone: i % 4 === 0 ? "Militari" : "Sector 6", neighborhood: i % 2 === 0 ? "Militari" : "Titan",
  property_type: i % 5 === 0 ? "Casă" : "Apartament", price: 100 + i * 10, surface: 30 + i, rooms: i % 6 + 1,
  title: i % 2 === 0 ? "Apartament parcare" : "Apartament balcon", floor_num: i % 8, year_built: i % 3 === 0 ? null : 1980 + i,
  transaction_type: i % 2 === 0 ? "Vânzare" : "Închiriere",
}));
const norm = (s: string | null) => (s ?? "").toLowerCase().replaceAll("ș", "s").replaceAll("ă", "a").replaceAll("ț", "t");
const today = "2026-11-28T00:00:00Z";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE anon;
    CREATE TABLE listings(id uuid PRIMARY KEY,source text,is_owner boolean,first_seen_at timestamptz,scraped_at timestamptz,
    county text,city text,zone text,neighborhood text,property_type text,price numeric,surface numeric,rooms integer,
    floor_num integer,year_built integer,title text,description text,location text,external_id text,transaction_type text,
    county_key text,city_key text,zone_key text,neighborhood_key text);
    GRANT SELECT ON listings TO authenticated;
    ALTER TABLE listings ENABLE ROW LEVEL SECURITY;
    CREATE POLICY listings_read ON listings TO authenticated USING (source <> 'blocked');`);
  for (const row of rows) {
    await db.query(`INSERT INTO listings SELECT * FROM jsonb_populate_record(null::listings,$1::jsonb)`, [JSON.stringify({
      ...row, scraped_at: row.first_seen_at, county_key: norm(row.county), city_key: norm(row.city), zone_key: norm(row.zone), neighborhood_key: norm(row.neighborhood),
    })]);
  }
  await db.exec(`INSERT INTO listings(id,source,is_owner) VALUES ('ffffffff-ffff-4fff-8fff-ffffffffffff','blocked',true)`);
  await db.exec(readFileSync("drizzle/migrations/0364_owner_listings_indexed_pagination.sql", "utf8"));
  await db.exec(readFileSync("drizzle/migrations/0365_owner_listings_day_alias.sql", "utf8"));
  await db.exec(readFileSync("drizzle/migrations/0366_owner_listings_preserve_page_sizes.sql", "utf8"));
  // 0375: doar definițiile de funcții (ștergerea datelor și constrângerea nu se aplică tabelului de test).
  const retired = readFileSync("drizzle/migrations/0375_remove_facebook_owner_listings.sql", "utf8");
  await db.exec(retired.slice(retired.indexOf("-- 2)"), retired.indexOf("CREATE OR REPLACE FUNCTION public.refresh_public_llms_statistics")));
  await db.exec("SET ROLE authenticated");
});
afterAll(async () => { await db.close(); });

async function page(filters: Record<string, unknown>, offset = 0, sort = "newest") {
  const result = await db.query<{ result: Page }>("SELECT owner_listings_page($1::jsonb,$2,15,$3,$4::timestamptz) result", [JSON.stringify(filters), offset, sort, today]);
  const value = result.rows[0]?.result;
  if (!value) throw new Error("Missing page");
  return value;
}

const cases: { name: string; places: PlaceChoice[]; extra?: Record<string, unknown>; match?: (r: Row) => boolean }[] = [
  { name: "fără filtre", places: [] },
  { name: "județ", places: legacyPlaceChoices("Ilfov") },
  { name: "oraș București fără județ", places: legacyPlaceChoices(undefined, "București") },
  { name: "zonă", places: legacyPlaceChoices("București", "București", "Militari") },
  { name: "mai multe zone și localități", places: [...legacyPlaceChoices("București", "București", ["Militari", "Titan"]), ...legacyPlaceChoices("Ilfov", "Chiajna")] },
  { name: "filtre combinate", places: legacyPlaceChoices("București", "București", "Militari"), extra: { priceMin: 200, priceMax: 800, rooms: [2,5], terms: ["parcare"], category: "apartamente", surfaceMin: 40, surfaceMax: 100, floorMax: 6, yearMin: 2000, yearUnknown: true, transaction: "sale" }, match: r => r.price >= 200 && r.price <= 800 && (r.rooms === 2 || r.rooms >= 5) && r.title.includes("parcare") && r.property_type === "Apartament" && r.surface >= 40 && r.surface <= 100 && r.floor_num <= 6 && (r.year_built === null || r.year_built >= 2000) && r.transaction_type === "Vânzare" },
];

describe("SQL reproduces the former filters and interleaveNewest", () => {
  it("preserves the existing 200-row page option without truncating it", async () => {
    const result = await db.query<{ result: Page }>("SELECT owner_listings_page('{}',0,200,'newest',$1::timestamptz) result", [today]);
    expect(result.rows[0]?.result.items).toHaveLength(200);
  });
  it.each(cases)("$name: same IDs, total, order and newToday across pages", async ({ places, extra, match }) => {
    const expected = interleaveNewest(rows.filter(r => r.is_owner && placeMatches(r, places) && (!match || match(r))));
    expect(expected.length).toBeGreaterThan(0);
    const actual: string[] = [];
    for (let offset = 0; offset < expected.length + 15; offset += 15) {
      const result = await page({ places, ...extra }, offset);
      expect(result.total).toBe(expected.length);
      expect(result.newToday).toBe(expected.filter(r => (r.first_seen_at ?? "") >= today).length);
      expect(result.items.map(r => r.id)).toEqual(expected.slice(offset, offset + 15).map(r => r.id));
      actual.push(...result.items.map(r => r.id));
    }
    expect(actual).toEqual(expected.map(r => r.id));
  });
  it("keeps legacy city/zone keys and exact source filters", async () => {
    const expected = interleaveNewest(rows.filter(r => r.is_owner && r.source === "olx" && r.city === "București" && ["Militari", "Titan"].includes(r.neighborhood ?? "")));
    expect((await page({ city: "bucuresti", zone: ["militari", "titan"], source: "olx" })).items.map(r => r.id)).toEqual(expected.slice(0,15).map(r => r.id));
  });
  it("ignores the retired Facebook scope and keeps RLS", async () => {
    const expected = interleaveNewest(rows.filter(r => r.is_owner));
    const legacy = await page({ scope: "facebook" });
    expect(legacy.total).toBe(expected.length);
    expect(legacy.items.map(r => r.id)).toEqual(expected.slice(0,15).map(r => r.id));
    expect((await page({ source: "blocked" })).total).toBe(0);
    expect((await page({ source: "facebook" })).total).toBe(0);
  });
  it.each(["price_asc", "price_desc", "surface_desc"])("preserves %s", async sort => {
    const expected = rows.filter(r => r.is_owner).sort((a,b) => sort === "price_asc" ? a.price-b.price : sort === "price_desc" ? b.price-a.price : b.surface-a.surface);
    const result = await page({}, 15, sort);
    expect(result.total).toBe(expected.length);
    expect(result.items.map(r => r.id)).toEqual(expected.slice(15,30).map(r => r.id));
  });
  it("quotes malicious geography constants without widening results", async () => {
    expect((await page({ places: [{kind:"zone",county:"",city:"",zone:"militari' OR TRUE --"}] })).total).toBe(0);
  });
  it("weighted SQL facets equal the original complete-row facets", async () => {
    const result = await db.query<{ result: GeographyRow[] }>("SELECT owner_listings_facets('habitoo') result");
    const grouped = result.rows[0]?.result ?? [];
    const original = rows.filter(r => r.is_owner);
    expect(grouped.length).toBeLessThan(original.length);
    expect(buildSearchPlaces(grouped)).toEqual(buildSearchPlaces(original));
    expect(buildListingFacets(grouped)).toEqual(buildListingFacets(original));
  });
});

it("real server handlers read one page/one aggregate RPC, never batches", async () => {
  const rpc = vi.fn((name: string, args: Record<string, unknown> = {}) => ({ abortSignal: () => ({ then: async (resolve: (r: unknown) => void) => {
    const result = name === "owner_listings_page"
      ? await db.query<{ result: unknown }>("SELECT owner_listings_page($1::jsonb,$2,$3,$4,$5::timestamptz) result", [JSON.stringify(args['_filters']),args['_offset'],args['_limit'],args['_sort'],args['_today']])
      : await db.query<{ result: unknown }>("SELECT owner_listings_facets() result");
    resolve({data:result.rows[0]?.result,error:null});
  } }) }));
  const from = vi.fn(); const context = {supabase:{rpc,from}};
  const handler = getOwnerListings as unknown as (v: unknown) => Promise<Page>;
  const result = await handler({data:privateListingsFiltersSchema.parse({places:legacyPlaceChoices(undefined,"București","Militari")}),context});
  expect(result.total).toBeGreaterThan(0); expect(rpc).toHaveBeenCalledTimes(1); expect(from).not.toHaveBeenCalled();
  const facets = getOwnerListingFacets as unknown as (v:unknown) => Promise<{places:unknown[]}>;
  expect((await facets({context})).places.length).toBeGreaterThan(0);
  expect(rpc).toHaveBeenCalledTimes(2);
});
