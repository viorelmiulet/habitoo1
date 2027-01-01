// PI1 — sectorul Bucureștiului, tipul și încadrarea terenului la cerere (?include=location_sector,land) și CUI-ul fictiv
// al agenției de test. Numai date inventate; baza de date este una de probă, în memorie.
import { describe, expect, it, vi, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { handleListing, handleListings, handleTaxonomies, type PartnerReadStore, type StoredListing } from "./read.server";
import {
  LAND_TAXONOMIES, TAXONOMIES, bucharestSector, diffListings, mapListingExtras, stableJson,
  type ListingExtras, type ListingExtrasRow, type ListingStateRow, type PartnerListing,
} from "./schema";
import { syncPortalOrganization, type SyncBatch, type SyncDeps } from "./sync.server";
import { SANDBOX_AGENCY_ID, SANDBOX_CUI, SANDBOX_LEGAL_NAME, SANDBOX_LISTING_EXTRAS, sandboxAgents, sandboxListings } from "./sandbox";
import type { PartnerContext } from "./core.server";

const A = "11111111-1111-4111-8111-111111111111";
const L1 = "44444444-4444-4444-8444-444444444444", DEV = "33333333-3333-4333-8333-333333333333";
const ctx = { identity: { environment: "live" }, portal: { slug: "p1" }, requestId: "r" } as unknown as PartnerContext;
const templates = sandboxListings({ apartment: "https://x/a.jpg", house: "https://x/h.jpg", land: "https://x/l.jpg" }, "2026-01-01T00:00:00Z");
const payload: PartnerListing = { ...templates[3]!, id: L1, agency_id: A };
const LAND: ListingExtras = { sector: 6, land_type: "construibil", land_classification: "intravilan" };
const stored = (over: Partial<StoredListing> = {}): StoredListing => ({ property_id: L1, organization_id: A, visible: true, payload, updated_at: "2026-01-02T00:00:00Z", withdrawn_at: null, development_id: DEV, extras: LAND, ...over });
const store = (row: StoredListing): PartnerReadStore => ({
  scope: async () => ({ known: [A], active: new Map([[A, null]]) }),
  organizations: async () => [], agents: async () => [], maxSeq: async () => 0, events: async () => [],
  listings: async () => [row], listing: async () => row, developments: async () => [], development: async () => null,
});
const one = async (query: string, row = stored()) => (await handleListing(ctx, store(row), L1, new URL(`https://h/listings/x${query}`))).text();
const list = async (query: string, row = stored()) => (await handleListings(ctx, store(row), new URL(`https://h/listings${query}`))).text();
const legacy = JSON.stringify({ ...payload, updated_at: "2026-01-02T00:00:00Z", withdrawn_at: null });

describe("PI1 — răspunsul fără include rămâne identic", () => {
  it("/listings și /listings/{id} nu se schimbă, deși datele la cerere sunt salvate", async () => {
    expect(await one("")).toBe(legacy);
    expect(await list("")).toBe(JSON.stringify({ data: [JSON.parse(legacy)], next_cursor: null }));
    expect(legacy).not.toMatch(/sector|land_type|land_classification|development_id/);
  });
  it("o valoare necunoscută în include este ignorată, ca până acum", async () => {
    expect(await one("?include=necunoscut")).toBe(legacy);
    expect(await list("?include=sector,teren,")).toBe(JSON.stringify({ data: [JSON.parse(legacy)], next_cursor: null }));
  });
  it("include=development singur dă exact răspunsul dinainte", async () => {
    expect(await one("?include=development")).toBe(JSON.stringify({ ...JSON.parse(legacy), development_id: DEV }));
  });
  it("/taxonomies fără include rămâne identic", async () => {
    expect(await handleTaxonomies().text()).toBe(JSON.stringify(TAXONOMIES));
    expect(await handleTaxonomies(new URL("https://h/taxonomies")).text()).toBe(JSON.stringify(TAXONOMIES));
    expect(await handleTaxonomies(new URL("https://h/taxonomies?include=altceva")).text()).toBe(JSON.stringify(TAXONOMIES));
  });
});

describe("PI1 — câmpurile la cerere", () => {
  it("location_sector adaugă numai location.sector", async () => {
    const body = JSON.parse(await one("?include=location_sector"));
    expect(body.location).toEqual({ ...payload.location, sector: 6 });
    expect(body).not.toHaveProperty("land_type");
    expect(body).not.toHaveProperty("development_id");
  });
  it("land adaugă numai tipul și încadrarea", async () => {
    const body = JSON.parse(await one("?include=land"));
    expect(body.land_type).toBe("construibil");
    expect(body.land_classification).toBe("intravilan");
    expect(body.location).not.toHaveProperty("sector");
  });
  it("se combină cu development, separate prin virgulă sau repetate", async () => {
    for (const q of ["?include=location_sector,land,development", "?include=development&include=land&include=location_sector", "?include=%20land%20,location_sector,development,x"]) {
      const body = JSON.parse(await one(q));
      expect([body.location.sector, body.land_type, body.land_classification, body.development_id]).toEqual([6, "construibil", "intravilan", DEV]);
    }
    const page = JSON.parse(await list("?include=location_sector,land"));
    expect(page.data[0].location.sector).toBe(6);
    expect(page.data[0].land_type).toBe("construibil");
  });
  it("lipsa datelor, valorile în afara contractului și anunțul retras dau null", async () => {
    for (const extras of [null, undefined, {}, { sector: 7, land_type: "rezidentiala", land_classification: "altceva" }, { sector: "6" }]) {
      const body = JSON.parse(await one("?include=location_sector,land", stored({ extras })));
      expect([body.location.sector, body.land_type, body.land_classification]).toEqual([null, null, null]);
    }
    const gone = JSON.parse(await one("?include=location_sector,land,development", stored({ visible: false, withdrawn_at: new Date().toISOString() })));
    expect([gone.status, gone.location.sector, gone.land_type, gone.land_classification, gone.development_id]).toEqual(["withdrawn", null, null, null, null]);
  });
  it("/taxonomies?include=land adaugă cele două liste după cele existente", async () => {
    const body = await handleTaxonomies(new URL("https://h/taxonomies?include=land")).json();
    expect(Object.keys(body)).toEqual([...Object.keys(TAXONOMIES), "land_type", "land_classification"]);
    expect(body.land_type.map((t: { code: string }) => t.code)).toEqual(["construibil", "agricol", "padure", "livada", "faneata", "pasune", "iaz"]);
    expect(body.land_classification).toEqual(LAND_TAXONOMIES.land_classification);
  });
});

describe("PI1 — sectorul", () => {
  it("vine întâi din codul SIRUTA al sectorului", () => {
    expect(bucharestSector({ county: "Bucureşti", city: "Sector 2", locality_siruta_code: 179196 })).toBe(6);
    expect([179141, 179150, 179169, 179178, 179187, 179196].map(code => bucharestSector({ county: "București", city: "București", locality_siruta_code: code }))).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it("apoi din textul localității", () => {
    expect(bucharestSector({ county: "Bucureşti", city: "Sector 6", locality_siruta_code: null })).toBe(6);
    expect(bucharestSector({ county: "București", city: "Bucureşti Sectorul 3" })).toBe(3);
    expect(bucharestSector({ county: "Municipiul Bucuresti", city: "sectorul 1", locality_siruta_code: 179132 })).toBe(1);
  });
  it("lipsește când agenția nu l-a completat și nu se deduce din cartier", () => {
    expect(bucharestSector({ county: "București", city: "București", locality_siruta_code: 179132 })).toBeNull();
    expect(bucharestSector({ county: "București", city: "Sector 7" })).toBeNull();
    expect(mapListingExtras({ property_type: "apartment", county: "București", city: "București", locality_siruta_code: null, destination: null, land_classification: null, district: "Sector 4", lat: 44.4, lng: 26.1 } as never).sector).toBeNull();
  });
  it("este null în afara Bucureștiului, orice ar scrie localitatea sau codul", () => {
    expect(bucharestSector({ county: "Ilfov", city: "Sector 6", locality_siruta_code: 179196 })).toBeNull();
    expect(bucharestSector({ county: null, city: "Sector 1" })).toBeNull();
    expect(bucharestSector({ county: "Cluj", city: "Cluj-Napoca" })).toBeNull();
  });
});

describe("PI1 — terenul", () => {
  const row = (over: Record<string, unknown>) => mapListingExtras({ property_type: "land", county: "Ilfov", city: "Chiajna", locality_siruta_code: null, destination: null, land_classification: null, ...over } as never);
  it("teren cu date", () => {
    expect(row({ destination: "Pădure", land_classification: "extravilan" })).toEqual({ sector: null, land_type: "padure", land_classification: "extravilan" });
    expect(row({ destination: "Fâneață", land_classification: "Intravilan " })).toEqual({ sector: null, land_type: "faneata", land_classification: "intravilan" });
  });
  it("teren fără date sau cu o valoare din afara listei", () => {
    expect(row({})).toEqual({ sector: null, land_type: null, land_classification: null });
    expect(row({ destination: "Rezidențială", land_classification: "necunoscut" })).toEqual({ sector: null, land_type: null, land_classification: null });
  });
  it("alt tip de proprietate nu primește tip sau încadrare de teren", () => {
    expect(row({ property_type: "house", destination: "Construibil", land_classification: "intravilan" })).toEqual({ sector: null, land_type: null, land_classification: null });
  });
});

describe("PI1 — evenimente", () => {
  const h = (v: string) => v;
  const listing = { ...templates[3]!, id: L1, agency_id: A };
  const prev = (extras: unknown): ListingStateRow => ({ property_id: L1, organization_id: A, agent_id: listing.agent_id, content_hash: stableJson(listing), visible: true, payload: listing, extras });
  it("amprenta anunțului nu se schimbă, deci nimic nu e retrimis", () => {
    expect(diffListings([prev(null)], [listing], h)).toEqual([]);
    const backfill: ListingExtrasRow[] = [];
    expect(diffListings([prev(null)], [listing], h, {}, { extras: { [L1]: LAND }, backfill })).toEqual([]);
    expect(backfill).toEqual([{ property_id: L1, extras: LAND }]);
  });
  it("aceleași date salvate = nicio schimbare și nicio completare", () => {
    const backfill: ListingExtrasRow[] = [];
    expect(diffListings([prev({ land_classification: "intravilan", land_type: "construibil", sector: 6 })], [listing], h, {}, { extras: { [L1]: LAND }, backfill })).toEqual([]);
    expect(backfill).toEqual([]);
  });
  it("schimbarea tipului sau a încadrării terenului este o modificare, cu aceeași amprentă", () => {
    for (const next of [{ ...LAND, land_type: "agricol" }, { ...LAND, land_classification: "extravilan" }, { ...LAND, sector: null }]) {
      const backfill: ListingExtrasRow[] = [];
      const out = diffListings([prev(LAND)], [listing], h, {}, { extras: { [L1]: next }, backfill });
      expect(out).toHaveLength(1);
      expect(out[0]).toMatchObject({ property_id: L1, visible: true, content_hash: stableJson(listing), extras: next });
      expect(backfill).toEqual([]);
    }
  });

  function deps(previous: ListingStateRow[], extras: Record<string, ListingExtras>) {
    const apply = vi.fn(async (_portal: string, _batch: SyncBatch) => {});
    const backfill = vi.fn(async (_portal: string, _org: string, _rows: ListingExtrasRow[]) => {});
    const d: SyncDeps = {
      agencyActive: async () => true, agencyState: async () => ({ active: true }), agentState: async () => [], activeAgents: async () => [],
      eligibleListings: async () => [listing], listingState: async () => previous,
      listingExtras: async () => extras, backfillListingExtras: backfill, apply,
    };
    return { d, apply, backfill };
  }
  it("publicarea versiunii: anunțul neschimbat nu primește eveniment, doar completarea în liniște", async () => {
    const { d, apply, backfill } = deps([prev(null)], { [L1]: LAND });
    expect(await syncPortalOrganization("p1", A, d, h)).toEqual({ listings: 0, agents: 0, agencies: 0 });
    expect(apply).not.toHaveBeenCalled();
    expect(backfill).toHaveBeenCalledWith("p1", A, [{ property_id: L1, extras: LAND }]);
    const again = deps([prev(LAND)], { [L1]: LAND });
    await syncPortalOrganization("p1", A, again.d, h);
    expect(again.apply).not.toHaveBeenCalled();
    expect(again.backfill).not.toHaveBeenCalled();
  });
  it("schimbarea tipului de teren ajunge în lotul care scrie listing.upserted", async () => {
    const { d, apply, backfill } = deps([prev(LAND)], { [L1]: { ...LAND, land_type: "livada" } });
    expect((await syncPortalOrganization("p1", A, d, h)).listings).toBe(1);
    expect(apply.mock.calls[0]![1].listings).toEqual([expect.objectContaining({ property_id: L1, visible: true, extras: { ...LAND, land_type: "livada" } })]);
    expect(backfill).not.toHaveBeenCalled();
  });
  it("un portal fără datele la cerere se sincronizează ca înainte", async () => {
    const { d, apply } = deps([prev(null)], {});
    delete d.listingExtras; delete d.backfillListingExtras;
    await syncPortalOrganization("p1", A, d, h);
    expect(apply).not.toHaveBeenCalled();
  });
});

describe("PI1 — baza de date de probă: sincronizare și mediul de test", () => {
  const REAL = "aaaaaaaa-0000-4000-8000-0000000000e1", P = "portal-demo", LX = "55555555-5555-4555-8555-555555555555";
  let db: PGlite;
  const rows = async <T,>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
  const events = async () => Number((await rows<{ n: number }>("SELECT count(*)::int n FROM partner_api_events"))[0]!.n);
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE organizations(id uuid PRIMARY KEY, name text, is_demo boolean DEFAULT false, cui text, legal_name text);
      CREATE TABLE partner_api_test_agencies(organization_id uuid PRIMARY KEY);
      CREATE TABLE dynamic_feed_portals(slug text PRIMARY KEY, active boolean, integration_mode text);
      CREATE TABLE partner_api_sandbox_templates(kind text, id uuid, payload jsonb, PRIMARY KEY(kind,id));
      CREATE TABLE partner_api_sandbox_data(portal text, kind text, external_id text, payload jsonb);
      CREATE TABLE partner_api_agency_state(portal text, organization_id uuid, active boolean, activated_at timestamptz, deactivated_at timestamptz, updated_at timestamptz DEFAULT now(), PRIMARY KEY(portal,organization_id));
      CREATE TABLE partner_api_listing_state(portal text, property_id uuid, organization_id uuid, agent_id uuid, content_hash text, visible boolean, payload jsonb,
        first_visible_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(), withdrawn_at timestamptz, development_id uuid, PRIMARY KEY(portal,property_id));
      CREATE TABLE partner_api_agent_state(portal text, agent_id uuid, organization_id uuid, content_hash text, payload jsonb, updated_at timestamptz DEFAULT now(), PRIMARY KEY(portal,agent_id));
      CREATE TABLE partner_api_development_state(portal text, development_id uuid, organization_id uuid, content_hash text, visible boolean, payload jsonb, updated_at timestamptz DEFAULT now(), withdrawn_at timestamptz, PRIMARY KEY(portal,development_id));
      CREATE TABLE partner_api_events(seq bigserial PRIMARY KEY, portal text, type text, entity_type text, entity_id uuid, organization_id uuid, occurred_at timestamptz DEFAULT now());
      INSERT INTO organizations(id,name,is_demo,cui,legal_name) VALUES ('${SANDBOX_AGENCY_ID}','Habitoo Partner API Sandbox',true,NULL,NULL), ('${REAL}','Agenție Inventată',false,'RO11111111','Agenție Inventată SRL');
      INSERT INTO partner_api_test_agencies VALUES ('${SANDBOX_AGENCY_ID}');
      INSERT INTO dynamic_feed_portals VALUES ('${P}',true,'api');
    `);
    for (const l of templates) await db.query("INSERT INTO partner_api_sandbox_templates VALUES('listing',$1,$2)", [l.id, JSON.stringify(l)]);
    for (const a of sandboxAgents) await db.query("INSERT INTO partner_api_sandbox_templates VALUES('agent',$1,$2)", [a.id, JSON.stringify(a)]);
    await db.query("INSERT INTO partner_api_listing_state(portal,property_id,organization_id,content_hash,visible,payload,updated_at) VALUES($1,$2,$3,'h',true,'{}','2026-01-01T00:00:00Z')", [P, LX, REAL]);
    await db.exec(readFileSync("drizzle/migrations/0488_pi1_partner_listing_extras.sql", "utf8"));
  }, 60000);

  it("migrarea atinge numai agenția de test și nu scrie niciun eveniment", async () => {
    expect(await rows("SELECT cui, legal_name FROM organizations WHERE id=$1", [SANDBOX_AGENCY_ID])).toEqual([{ cui: "RO00000000", legal_name: "Agenția Demo Habitoo — FICTIV" }]);
    expect(await rows("SELECT cui, legal_name FROM organizations WHERE id=$1", [REAL])).toEqual([{ cui: "RO11111111", legal_name: "Agenție Inventată SRL" }]);
    expect(await rows("SELECT extras, updated_at::text u FROM partner_api_listing_state WHERE property_id=$1", [LX])).toEqual([{ extras: null, u: expect.stringContaining("2026-01-01") }]);
    expect(await events()).toBe(0);
    expect([SANDBOX_CUI, SANDBOX_LEGAL_NAME]).toEqual(["RO00000000", "Agenția Demo Habitoo — FICTIV"]);
  });
  it("după /sandbox/reset: CUI-ul fictiv este prezent, două anunțuri au sector, unul nu, iar terenul are tip și încadrare", async () => {
    await db.query("UPDATE organizations SET cui=NULL, legal_name=NULL WHERE id=$1", [SANDBOX_AGENCY_ID]);
    await db.query("SELECT partner_api_sandbox_reset($1)", [P]);
    await db.query("SELECT partner_api_sandbox_reset($1)", [P]);
    expect(await rows("SELECT cui, legal_name FROM organizations WHERE id=$1", [SANDBOX_AGENCY_ID])).toEqual([{ cui: "RO00000000", legal_name: "Agenția Demo Habitoo — FICTIV" }]);
    const state = await rows<{ property_id: string; extras: ListingExtras; type: string; county: string }>(
      "SELECT property_id::text, extras, payload->>'property_type' AS type, payload->'location'->>'county' AS county FROM partner_api_listing_state WHERE portal=$1 AND organization_id=$2 AND visible ORDER BY property_id", [P, SANDBOX_AGENCY_ID]);
    expect(state).toHaveLength(12);
    expect(Object.fromEntries(state.map(r => [r.property_id, r.extras]))).toEqual(SANDBOX_LISTING_EXTRAS);
    expect(state.every(r => r.county === "București")).toBe(true);
    expect(state.filter(r => r.extras.sector !== null).length).toBeGreaterThanOrEqual(2);
    expect(state.filter(r => r.extras.sector === null).length).toBeGreaterThanOrEqual(1);
    const lands = state.filter(r => r.type === "land");
    expect(lands).toHaveLength(2);
    expect(lands.every(r => r.extras.land_type && r.extras.land_classification)).toBe(true);
    expect(state.filter(r => r.type !== "land").every(r => r.extras.land_type === null && r.extras.land_classification === null)).toBe(true);
    expect(await rows("SELECT cui FROM organizations WHERE id=$1", [REAL])).toEqual([{ cui: "RO11111111" }]);
  });
  it("completarea în liniște nu scrie eveniment, nu mută data și nu suprascrie", async () => {
    const before = await events();
    expect((await rows<{ n: number }>("SELECT partner_api_backfill_listing_extras($1,$2,$3::jsonb) n", [P, REAL, JSON.stringify([{ property_id: LX, extras: LAND }])]))[0]!.n).toBe(1);
    expect((await rows<{ n: number }>("SELECT partner_api_backfill_listing_extras($1,$2,$3::jsonb) n", [P, REAL, JSON.stringify([{ property_id: LX, extras: { ...LAND, land_type: "iaz" } }])]))[0]!.n).toBe(0);
    expect(await rows("SELECT extras, content_hash, updated_at::text u FROM partner_api_listing_state WHERE property_id=$1", [LX])).toEqual([{ extras: LAND, content_hash: "h", u: expect.stringContaining("2026-01-01") }]);
    expect(await events()).toBe(before);
  });
  it("schimbarea tipului de teren scrie un singur listing.upserted și păstrează datele noi", async () => {
    const before = await events();
    const change = { property_id: LX, organization_id: REAL, agent_id: null, content_hash: "h", visible: true, payload: {}, development_id: null, extras: { ...LAND, land_type: "livada" } };
    await db.query("SELECT partner_api_apply_sync($1,'[]'::jsonb,$2::jsonb,'[]'::jsonb)", [P, JSON.stringify([change])]);
    expect(await rows("SELECT type, entity_id::text id FROM partner_api_events WHERE seq > $1", [before])).toEqual([{ type: "listing.upserted", id: LX }]);
    expect(await rows("SELECT extras FROM partner_api_listing_state WHERE property_id=$1", [LX])).toEqual([{ extras: { ...LAND, land_type: "livada" } }]);
  });
  it("funcțiile noi sunt numai pentru server", () => {
    const sql = readFileSync("drizzle/migrations/0488_pi1_partner_listing_extras.sql", "utf8");
    for (const fn of ["partner_api_apply_sync(text,jsonb,jsonb,jsonb,jsonb)", "partner_api_backfill_listing_extras(text,uuid,jsonb)", "partner_api_sandbox_reset(text)"]) {
      expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${fn} FROM PUBLIC, anon, authenticated;`);
      expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${fn} TO service_role;`);
    }
    expect(sql).not.toMatch(/UPDATE public\.properties|DELETE FROM public\.(properties|organizations)/);
  });
});

describe("PI1 — documentația publică", () => {
  const spec = JSON.parse(readFileSync("public/dezvoltatori/partner-api.json", "utf8"));
  const text = JSON.stringify(spec);
  it("versiunea 1.4.1 (precizarea TVA FINAL peste 1.4.0), CUI-ul fictiv și schema veche neatinsă", () => {
    expect(spec.info.version).toBe("1.4.1");
    // TVA FINAL: câmpul rămâne în aceeași formă, cu sensul scris explicit și câte un exemplu; exemplele nu mai au null.
    const vat = spec.components.schemas.Listing.properties.offers.items.properties.vat_included;
    expect(vat.anyOf).toEqual([{ type: "boolean" }, { type: "null" }]);
    expect(vat.description).toContain("true = prețul afișat este cel final, nu se adaugă TVA");
    expect(vat.description).toContain("false = la preț se adaugă TVA");
    expect(vat.description).toContain("54.000 € + TVA");
    expect(text).not.toContain('"vat_included":null');
    const docs = readFileSync("src/components/marketing/PartnerDeveloperDocs.tsx", "utf8");
    expect(docs).toContain("1.4.1 · 1 ianuarie 2027");
    expect(docs).toContain('"vat_included": true, "negotiable": false }   →  54.000 €');
    expect(docs).toContain('"vat_included": false, "negotiable": false }  →  54.000 € + TVA');
    const feed = JSON.parse(readFileSync("public/dezvoltatori/openapi.json", "utf8"));
    expect(readFileSync("src/lib/documentation-assets/feed.openapi.json", "utf8")).toBe(readFileSync("public/dezvoltatori/openapi.json", "utf8"));
    expect(feed.info.version).toBe("1.5.1");
    expect(feed["x-developer-guide"].history[0]).toMatchObject({ version: "1.5.1", date: "2027-01-01" });
    expect(feed["x-developer-guide"].history[0].description).toContain("true = prețul afișat este cel final, nu se adaugă TVA; false = la preț se adaugă TVA");
    const feedText = JSON.stringify(feed);
    expect(feedText).toContain("54.000 € + TVA");
    // Nota din istoric nu numește niciun portal.
    for (const name of ["imox", "cauta", "vand-ro", "dealalert", "propri"]) expect((feed["x-developer-guide"].history[0].description + docs.slice(docs.indexOf("1.4.1 ·"), docs.indexOf("1.4.0 ·"))).toLowerCase()).not.toContain(name);
    expect(readFileSync("src/lib/documentation-assets/partner.openapi.json", "utf8")).toBe(readFileSync("public/dezvoltatori/partner-api.json", "utf8"));
    expect(text).toContain("RO00000000");
    expect(text).not.toContain("DEMO-FICTIV-000");
    const listing = spec.components.schemas.Listing;
    expect(listing.additionalProperties).toBe(false);
    expect(Object.keys(listing.properties)).not.toEqual(expect.arrayContaining(["land_type"]));
    expect(Object.keys(listing.properties.location.properties)).not.toContain("sector");
    expect(Object.keys(spec.components.schemas.Taxonomies.properties)).not.toContain("land_type");
  });
  it("descrie opțiunile, cu exemplu, și spune că sectorul poate lipsi", () => {
    const withIncludes = spec.components.schemas.ListingWithIncludes;
    expect(withIncludes.properties.location.properties.sector).toMatchObject({ type: ["integer", "null"], minimum: 1, maximum: 6 });
    expect(withIncludes.properties.location.properties.sector.description).toContain("când agenția nu a completat sectorul");
    expect(withIncludes.required).toEqual(spec.components.schemas.Listing.required);
    const example = spec.paths["/listings/{id}"].get["x-examples"].include_location_sector_land;
    expect(example.request).toBe("?include=location_sector,land");
    expect([example.response.location.sector, example.response.land_type, example.response.land_classification]).toEqual([6, "construibil", "intravilan"]);
    expect(spec.paths["/taxonomies"].get["x-examples"].include_land.response).toEqual(LAND_TAXONOMIES);
    const page = readFileSync("src/components/marketing/PartnerDeveloperDocs.tsx", "utf8");
    expect(page).toContain("1.4.0 · 1 ianuarie 2027");
    expect(page).toContain("când agenția nu a completat sectorul");
    expect((text + page).toLowerCase()).not.toContain("imox");
  });
});
