/** PB1 — feed XML PropertyBook v1.4. Totul simulat; nicio cerere externă. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { XMLParser, XMLValidator } from "fast-xml-parser";

type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
function query(table: string) {
  const filters: [string, string, unknown][] = [];
  let range: [number, number] | null = null;
  const rows = () => (db[table] ?? []).filter(r => filters.every(([op, col, value]) => op === "eq" ? r[col] === value : op === "in" ? (value as unknown[]).includes(r[col]) : (r[col] ?? null) === value));
  const result = () => { const all = rows(); return { data: range ? all.slice(range[0], range[1] + 1) : all, count: all.length, error: null }; };
  const q = {
    select: () => q, order: () => q, limit: () => q, not: () => q, gte: () => q, lte: () => q,
    eq: (c: string, v: unknown) => { filters.push(["eq", c, v]); return q; },
    in: (c: string, v: unknown) => { filters.push(["in", c, v]); return q; },
    is: (c: string, v: unknown) => { filters.push(["is", c, v]); return q; },
    range: (from: number, to: number) => { range = [from, to]; return q; },
    insert: (row: Row) => { (db[table] ??= []).push(row); return q; },
    upsert: (raw: Row | Row[]) => { for (const row of Array.isArray(raw) ? raw : [raw]) (db[table] ??= []).push(row); return q; },
    update: (row: Row) => { for (const item of rows()) Object.assign(item, row); return q; },
    maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
    single: async () => ({ data: rows()[0] ?? null, error: null }),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve),
  };
  return q;
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (table: string) => query(table), rpc: async () => ({ data: null, error: null }) } }));

const { propertybookListings, propertybookDocument, propertybookDescription, stripContacts } = await import("./xml");
const { createDynamicFeedPortalCore } = await import("@/lib/dynamic-feed-portals.server");
const { handlePortalIndex, listPortalIndexedAgencies } = await import("@/lib/portals/clickimob/index-feed.server");
const { authorizeIndexKey } = await import("@/lib/site-feed/index-keys.server");
const { Route: XmlRoute } = await import("@/routes/api/public/portal/v1/$portal.propertybook[.]xml");
const { Route: JsonRoute } = await import("@/routes/api/public/sites/v1/properties");
const { leadSchema } = await import("@/lib/partner-api/write.server");

const ORG = "11111111-1111-4111-8111-111111111111";
const AGENT = "33333333-3333-4333-8333-333333333333";
const NO_PHONE = "33333333-3333-4333-8333-333333333334";
const id = (n: number) => `22222222-2222-4222-8222-22222222222${n}`;
const PORTAL = "propertybook";

function property(over: Row = {}): Row {
  return {
    id: id(1), organization_id: ORG, reference: "HB-1001", created_at: "2026-11-30T22:30:00Z", updated_at: "2026-12-01T10:00:00Z",
    property_type: "apartment", transaction_kind: "sale", for_sale: true, for_rent: false, status: "active", publish_status: "published", deleted_at: null,
    price: 120000, sale_price: 120000, rent_price: null, currency: "EUR", sale_currency: "EUR", rent_currency: null,
    county: "Cluj", city: "Cluj-Napoca", district: "Mărăști", address: "Str. Fictivă 7", street: "Fictivă", street_number: "7",
    lat: 46.77, lng: 23.6, location_precise: true, assigned_to: AGENT, public_slug: "apartament-fictiv-marasti",
    title: "Apartament 2 camere & balcon", description: "Apartament <b>luminos</b>.\nSunați la 0722 123 456 sau +40 (722) 123-456, email: agent@example.org. Preț 120000 EUR.",
    surface: 60, usable_surface: 54.5, built_surface: null, land_surface: null, rooms: 2, bathrooms: 1, kitchens: 1, balconies: null,
    layout: "Decomandat", floor: 3, building_floors: 10, build_year: 2019, building_structure: "Beton",
    furnishing: "Complet", heating: null, heating_systems: ["Centrală proprie"], parking: null, parking_spaces: null, garages: null,
    utilities: ["Curent electric", "Apă", "Gaz", "Fibră optică"], features: [], cooling_systems: ["Aer condiționat"],
    building_amenities: ["Interfon"], misc_features: [], windows: ["Termopan"], floor_finishes: ["Gresie"],
    commission: null, is_exclusive: false, tags: [],
    ...over,
  };
}
const parse = (xml: string) => new XMLParser({ parseTagValue: false, isArray: (_n, path) => ["feed.listings.listing", "feed.brokers.broker", "feed.agencies.agency", "feed.listings.listing.images.image"].includes(path as string) }).parse(xml).feed;
const listing = (over: Row = {}, extra: Partial<Parameters<typeof propertybookListings>[0]> = {}) => propertybookListings({
  property: property(over) as never, location: { street: "Fictivă", street_number: "7", coords: { lat: 46.77, lng: 23.6 } },
  images: ["https://crm.example.test/media/a", "https://crm.example.test/media/b"], url: "https://www.example.test/oferta/apartament-fictiv-marasti",
  agencyId: ORG, brokerId: AGENT, ...extra,
});
const AGENCY = { id: ORG, name: "Agenție fictivă", address: "Str. Exemplu 1", email: "office@example.org", phone: "0700000001", logo: "https://crm.example.test/logo" };
const BROKER = { id: AGENT, name: "Agent Fictiv", phone: "0700000002", email: "agent@example.org", agency: ORG, photo: null };
const doc = (xml: string[]) => propertybookDocument({ generatedAt: "2026-12-09T12:00:05Z", agency: AGENCY, brokers: [BROKER], listings: xml });

describe("PropertyBook XML v1.4 — mapare", () => {
  it("produce XML valid, bine format, cu metadata, client, agenție și broker", () => {
    const xml = doc(listing().xml);
    expect(XMLValidator.validate(xml)).toBe(true);
    const feed = parse(xml);
    expect(feed.metadata).toEqual({ date: "2026-12-09 14:00:05", version: "1.4" });
    expect(feed.client).toEqual({ phone: "0700000001", logo: "https://crm.example.test/logo" });
    expect(feed.agencies.agency).toEqual([AGENCY]);
    expect(feed.brokers.broker).toEqual([{ id: AGENT, name: "Agent Fictiv", phone: "0700000002", email: "agent@example.org", agency: ORG }]);
  });
  it("anunțul are <agency> și <broker> legate de secțiunile de sus", () => {
    const feed = parse(doc(listing().xml));
    const l = feed.listings.listing[0];
    expect(feed.agencies.agency.map((a: Row) => a["id"])).toContain(l.agency);
    expect(feed.brokers.broker.map((b: Row) => b["id"])).toContain(l.broker);
    expect(feed.brokers.broker[0].agency).toBe(l.agency);
  });
  it("mapează câmpurile cu numele exacte din specificație", () => {
    const l = parse(doc(listing({ commission: "2%", is_exclusive: true }).xml)).listings.listing[0];
    expect(l).toMatchObject({
      id: id(1), date_added: "2026-12-01", property_type: "residential", property_subtype: "appartment", listing_type: "sale",
      geo_location: { lat: "46.77", lon: "23.6" },
      address: { county: "Cluj", city: "Cluj-Napoca", neighbourhood: "Mărăști", street: "Fictivă", street_number: "7" },
      price: { price: "120000", currency: "EUR", price_type: "full", price_eur: "120000" },
      commission: "2%", exclusivity: "1", area: "54.5", title: "Apartament 2 camere & balcon",
      url: "https://www.example.test/oferta/apartament-fictiv-marasti", rooms: "2", bathrooms: "1", kitchens: "1",
      appartment_type: "Decomandat", floor: "3", building_floors: "10",
      air_conditionning: "1", internet: "1", television: "0", phone: "0", wather: "1", gas: "1", electricity: "1",
      termopan: "1", wood_floors: "0", security: "0", heatting_system: "individual", furnished: "full", build_year: "2019", build_materials: "Beton",
    });
    expect(l.images.image).toEqual(["https://crm.example.test/media/a", "https://crm.example.test/media/b"]);
    expect(l.price.rent_period).toBeUndefined();
  });
  it("tipuri: garsonieră = appartment, casă, comercial, birou, depozit, teren cu suprafața în area", () => {
    const type = (t: string, over: Row = {}) => { const l = parse(doc(listing({ property_type: t, ...over }).xml)).listings.listing[0]; return `${l.property_type}/${l.property_subtype}`; };
    expect(type("studio")).toBe("residential/appartment");
    expect(type("house")).toBe("residential/house");
    expect(type("commercial")).toBe("commercial/commerce");
    expect(type("office")).toBe("commercial/office");
    expect(type("industrial")).toBe("commercial/storage");
    const land = parse(doc(listing({ property_type: "land", land_surface: 800, usable_surface: null, surface: null }).xml)).listings.listing[0];
    expect(`${land.property_type}/${land.property_subtype}`).toBe("land/residential");
    expect(land.area).toBe("800"); expect(land.land_area).toBeUndefined(); expect(land.rooms).toBeUndefined();
    expect(listing({ property_type: "castel" })).toMatchObject({ xml: [], ids: [] });
  });
  it("vânzare + închiriere apare de două ori, cu {id}-V și {id}-I", () => {
    const r = listing({ for_rent: true, rent_price: 2500, rent_currency: "RON" });
    expect(r.ids).toEqual([`${id(1)}-V`, `${id(1)}-I`]);
    const [sale, rent] = parse(doc(r.xml)).listings.listing;
    expect(sale).toMatchObject({ id: `${id(1)}-V`, listing_type: "sale", price: { price: "120000", currency: "EUR", price_eur: "120000" } });
    expect(rent).toMatchObject({ id: `${id(1)}-I`, listing_type: "rent", price: { price: "2500", currency: "RON", price_type: "full", rent_period: "month" } });
    expect(rent.price.price_eur).toBeUndefined();
    expect(listing().ids).toEqual([id(1)]);
  });
  it("telefonul și emailul din descriere sunt scoase", () => {
    const l = parse(doc(listing().xml)).listings.listing[0];
    expect(l.description).toBe("Apartament luminos.\nSunați la sau. Preț 120000 EUR.");
    expect(stripContacts("Tel: 0744-111-222, mail a.b@firma.ro; alt nr 0040 744 111 222. Suprafață 1200 mp, an 2019.")).toBe("mail; alt nr. Suprafață 1200 mp, an 2019.");
    expect(propertybookDescription("<p>Rând 1</p><p>021.300.40.50</p>")).toBe("Rând 1");
  });
  it("câmpurile goale lipsesc, nu apar ca tag-uri goale", () => {
    const r = listing({ district: null, kitchens: null, layout: null, floor: null, building_floors: null, build_year: null, building_structure: "", furnishing: null,
      heating_systems: [], utilities: [], cooling_systems: [], features: [], building_amenities: [], windows: [], floor_finishes: [], description: " ", commission: " " },
      { images: [], url: null, brokerId: null, location: { street: null, street_number: null, coords: null } });
    const xml = doc(r.xml);
    expect(xml).not.toMatch(/<[a-z_]+\/>|<([a-z_]+)><\/\1>/);
    const l = parse(xml).listings.listing[0];
    for (const tag of ["broker", "geo_location", "commission", "exclusivity", "land_area", "description", "images", "url", "kitchens", "balconies", "appartment_type", "floor", "building_floors",
      "air_conditionning", "internet", "television", "security", "phone", "wather", "gas", "electricity", "termopan", "wood_floors", "heatting_system", "furnished", "parking", "garage", "paperwork", "build_year", "build_materials"]) {
      expect(l[tag], tag).toBeUndefined();
    }
    expect(l.address).toEqual({ county: "Cluj", city: "Cluj-Napoca" });
  });
  it("titlul și descrierea cu caractere speciale rămân XML valid", () => {
    const xml = doc(listing({ title: "A < B & C ]]> D", description: "x ]]> y & <z" }).xml);
    expect(XMLValidator.validate(xml)).toBe(true);
    expect(parse(xml).listings.listing[0].title).toBe("A < B & C ]]> D");
  });
  it("lead-ul acceptă ID-ul cu sufix de tranzacție din feed", () => {
    const base = { external_id: "pb-1", name: "Client fictiv", phone: "0700000000" };
    expect(leadSchema.parse({ ...base, listing_id: `${id(1)}-I` }).listing_id).toBe(id(1));
    expect(leadSchema.parse({ ...base, listing_id: id(1) }).listing_id).toBe(id(1));
    expect(leadSchema.safeParse({ ...base, listing_id: `${id(1)}-X` }).success).toBe(false);
  });
});

describe("PropertyBook XML v1.4 — endpoint, index și inventar comun", () => {
  const caller = (propertybook: boolean) => ({ rpc: async (_fn: string, args: Row) => {
    const prefix = (args["_prefixes"] as string[])[0]!;
    (db["dynamic_feed_portals"] ??= []).push({ slug: args["_slug"], display_name: args["_name"], key_prefix: prefix, website: args["_website"], logo_path: null, xml_enabled: args["_xml"], propertybook_xml_enabled: args["_propertybook"], active: true, show_public: false, integration_mode: "both" });
    (db["portal_index_keys"] ??= []).push({ id: "k1", portal: args["_slug"], prefix, last4: args["_last4"], key_hash: JSON.parse(args["_key_hash"] as string)[prefix], status: "active", source: "managed", key_type: "index" });
    expect(args["_propertybook"]).toBe(propertybook);
    return { data: prefix, error: null };
  } });
  const create = (propertybook = true) => createDynamicFeedPortalCore(caller(propertybook) as never, { slug: PORTAL, display_name: "PropertyBook.ro", website: "https://example.org", propertybook_xml_enabled: propertybook });
  const index = async (key: string) => (await handlePortalIndex(new Request(`http://localhost:8080/api/public/feed/${PORTAL}/index/test`), key, PORTAL, {
    indexKey: () => undefined, authorize: authorizeIndexKey, listAgencies: now => listPortalIndexedAgencies(now, PORTAL), log: async () => {}, rateLimited: () => false,
  })).json();
  const get = (route: { options: { server?: { handlers?: unknown } } }, url: string, params: Row = {}, bearer?: string) =>
    (route.options.server!.handlers as { GET: (c: { request: Request; params: Row }) => Promise<Response> }).GET({ request: new Request(url, bearer ? { headers: { authorization: `Bearer ${bearer}` } } : {}), params });

  beforeEach(() => {
    for (const key of Object.keys(db)) delete db[key];
    db["organizations"] = [{ id: ORG, name: "Agenție fictivă", status: "active", archived_at: null, email: "office@example.org", phone: "0700000001", material_address: "Str. Exemplu 1", logo_path: "x/logo.png", updated_at: "2026-11-07T00:00:00Z" }];
    db["portal_connections"] = [{ organization_id: ORG, portal: PORTAL, activated: true, updated_at: "2026-11-07T00:00:00Z" }];
    db["profiles"] = [
      { id: AGENT, organization_id: ORG, full_name: "Agent Fictiv", email: "cont@example.org", phone: "0700000002", avatar_url: null, is_active: true },
      { id: NO_PHONE, organization_id: ORG, full_name: "Fără Telefon", email: "x@example.org", phone: null, avatar_url: null, is_active: true },
    ];
    db["portal_agent_contacts"] = [{ portal: PORTAL, user_id: AGENT, email: "portal@example.org", phone: null }];
    db["properties"] = [
      property(),
      property({ id: id(2), reference: "HB-1002", property_type: "house", for_rent: true, rent_price: 900, rent_currency: "EUR", updated_at: "2026-12-02T10:00:00Z" }),
      property({ id: id(3), reference: "HB-1003", status: "sold" }),
      property({ id: id(4), reference: "HB-1004" }),
      property({ id: id(5), reference: "HB-1005", assigned_to: NO_PHONE }),
    ];
    db["portal_publications"] = [1, 2, 3, 5].map(n => ({ organization_id: ORG, portal_key: PORTAL, enabled: true, property_id: id(n) }));
    db["property_images"] = [
      { id: "img-1", organization_id: ORG, property_id: id(1), include_in_publish: true, is_confidential: false, is_primary: false, position: 2 },
      { id: "img-2", organization_id: ORG, property_id: id(1), include_in_publish: true, is_confidential: false, is_primary: true, position: 5 },
      { id: "img-3", organization_id: ORG, property_id: id(1), include_in_publish: true, is_confidential: true, is_primary: false, position: 1 },
    ];
  });

  it("indexul arată propertybook_xml_url doar dacă formatul e activat pentru portal", async () => {
    const on = await create();
    const body = await index(on.key);
    expect(body.agencies[0].propertybook_xml_url).toContain(`/api/public/portal/v1/${PORTAL}/propertybook.xml?token=`);
    expect(body.agencies[0].kyero_xml_url).toBeUndefined();
    db["dynamic_feed_portals"]![0]!["propertybook_xml_enabled"] = false;
    expect((await index(on.key)).agencies[0].propertybook_xml_url).toBeUndefined();
    expect((await get(XmlRoute, body.agencies[0].propertybook_xml_url, { portal: PORTAL })).status).toBe(401);
  });

  it("aceeași listă de anunțuri ca feedul JSON pentru aceeași cheie; brokerul folosește contactul de portal", async () => {
    const { key } = await create();
    const agency = (await index(key)).agencies[0];
    const json = await get(JsonRoute, `${agency.feed.base_url}/properties`, {}, agency.feed.token);
    expect(json.status).toBe(200);
    const jsonIds = ((await json.json()).data as { alias: string }[]).map(p => p.alias.replace(/^oferta-/, "")).sort();
    expect(jsonIds).toEqual([id(1), id(2)]);

    const response = await get(XmlRoute, agency.propertybook_xml_url, { portal: PORTAL });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/xml");
    const xml = await response.text();
    expect(XMLValidator.validate(xml)).toBe(true);
    const feed = parse(xml);
    const ids = feed.listings.listing.map((l: Row) => l["id"]);
    expect(ids).toEqual([`${id(2)}-V`, `${id(2)}-I`, id(1)]);
    expect([...new Set(ids.map((v: string) => v.replace(/-[VI]$/, "")))].sort()).toEqual(jsonIds);

    // Kyero citește același inventar comun: aceleași oferte, în aceeași ordine.
    const { buildBazarulKyeroFeed } = await import("@/lib/portals/bazaruldecase/feed.server");
    const kyero = await buildBazarulKyeroFeed({ organizationId: ORG, requestUrl: "http://localhost:8080/", portal: PORTAL });
    expect(kyero.offers).toBe(2);
    expect([...kyero.xml.matchAll(/<property><id>([^<]+)<\/id>/g)].map(m => m[1])).toEqual([`${id(2)}-sale`, `${id(2)}-rent`, `${id(1)}-sale`]);
    expect(kyero.xml).toContain("<email>portal@example.org</email>");

    expect(feed.agencies.agency).toHaveLength(1);
    expect(feed.agencies.agency[0]).toMatchObject({ id: ORG, name: "Agenție fictivă", address: "Str. Exemplu 1", email: "office@example.org", phone: "0700000001" });
    expect(feed.brokers.broker).toEqual([{ id: AGENT, name: "Agent Fictiv", phone: "0700000002", email: "portal@example.org", agency: ORG }]);
    for (const l of feed.listings.listing) { expect(l.agency).toBe(ORG); expect(l.broker).toBe(AGENT); }
    const first = feed.listings.listing.find((l: Row) => l["id"] === id(1));
    expect(first.images.image).toEqual(["http://localhost:8080/api/public/sites/v1/media/img-2", "http://localhost:8080/api/public/sites/v1/media/img-1"]);
    expect(first.url).toBe("http://localhost:8080/oferta/apartament-fictiv-marasti");
    expect(xml).not.toContain("0722"); expect(xml).not.toContain("agent@example.org");
  });

  it("o cheie a altui portal este respinsă, iar un anunț care nu poate fi redat oprește tot documentul (503)", async () => {
    const { key } = await create();
    const agency = (await index(key)).agencies[0];
    expect((await get(XmlRoute, agency.propertybook_xml_url.replace(/token=.*/, "token=hbzz_x.0000"), { portal: PORTAL })).status).toBe(401);
    db["properties"]![0]!["sale_currency"] = "USD";
    expect((await get(XmlRoute, agency.propertybook_xml_url, { portal: PORTAL })).status).toBe(503);
  });
});
