import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { displayLocalityName } from "./locality-suggestions";
import { prettyUatName, titleCaseRo } from "./ro-normalize";

// AP1 — funcția reală din migrare, rulată pe o bază de test din memorie. Nimic nu atinge baza aplicației.
const MIGRATION = "drizzle/migrations/0423_ap1_private_listing_import_location.sql";
const ORG = "00000000-0000-4000-8000-000000000001";
const AGENT = "00000000-0000-4000-8000-000000000002";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Place = { city: string | null; county: string | null; zone?: string | null; neighborhood?: string | null };
type Row = { city: string | null; county: string | null; district: string | null; county_siruta_code: number | null; uat_siruta_code: number | null; locality_siruta_code: number | null };

describe("import_private_listing completează județul și localitatea oficială", () => {
  let db: PGlite;
  let seq = 100;

  const addListing = async (place: Place) => {
    const id = uuid(++seq);
    await db.query(
      "insert into public.listings(id,source,external_id,title,description,price,currency,transaction_type,property_type,rooms,surface,floor,floor_num,city,county,zone,neighborhood,url,phone,raw_data,is_owner) values ($1,'anuntul',$2,'Test import','Descriere',1500,'EUR','Închiriere','Apartament',2,50,'3',3,$3,$4,$5,$6,'https://www.anuntul.ro/test','0700000000','{\"owner_name\":\"Proprietar Test\"}',true)",
      [id, `ext-${seq}`, place.city, place.county, place.zone ?? null, place.neighborhood ?? null],
    );
    return id;
  };
  const run = async (listing: string, property: string, images: string[] = [], consent = true) =>
    (await db.query<{ r: { propertyId: string; created: boolean } }>("select public.import_private_listing($1,$2,$3::jsonb,$4) as r", [listing, property, JSON.stringify(images.map((path) => ({ path }))), consent])).rows[0]!.r;
  const property = async (id: string) =>
    (await db.query<Row>("select city,county,district,county_siruta_code,uat_siruta_code,locality_siruta_code from public.properties where id=$1", [id])).rows[0]!;
  const importPlace = async (place: Place) => {
    const prop = uuid(++seq);
    expect(await run(await addListing(place), prop)).toEqual({ propertyId: prop, created: true });
    return property(prop);
  };

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
      create type public.transaction_kind as enum ('sale','rent');
      create function public.ro_normalize_name(_v text) returns text language sql immutable as $$
        select btrim(regexp_replace(lower(translate(coalesce(_v, ''),
          'ĂÂÎȘŞȚŢăâîșşțţÁÀÄÉÈËÍÏÓÖÚÜÇáàäéèëíïóöúüç', 'AAISSTTaaisstt AAAEEEIIOOUUCaaaeeeiioouuc')), '[^a-z0-9]+', ' ', 'g'), ' ') $$;
      create function public.listing_place_label(v text) returns text language sql immutable as $$
        select nullif(initcap(translate(regexp_replace(btrim(v), '^(MUNICIPIUL|ORAŞUL|ORAȘUL|ORAŞ|ORAȘ|COMUNA|JUDEŢUL|JUDEȚUL)\\s+', '', 'i'), 'şţŞŢ', 'șțȘȚ')), '') $$;
      create table public.profiles(id uuid primary key, organization_id uuid, is_active boolean, full_name text);
      create function public.current_org() returns uuid language sql stable as $$ select organization_id from public.profiles where id = auth.uid() $$;
      create sequence public.test_reference;
      create function public.next_property_reference() returns text language sql as $$ select 'HB-' || nextval('public.test_reference') $$;
      create table public.listings(id uuid primary key, source text, external_id text, title text, description text, price numeric, currency text, transaction_type text, property_type text,
        rooms integer, surface numeric, floor text, floor_num integer, city text, county text, zone text, neighborhood text, url text, phone text, raw_data jsonb, is_owner boolean);
      create table public.properties(id uuid primary key, organization_id uuid, reference text, title text, description text, property_type text, transaction_kind public.transaction_kind, status text,
        price numeric, currency text, for_sale boolean, for_rent boolean, sale_price numeric, sale_currency text, rent_price numeric, rent_currency text, surface numeric, usable_surface numeric, land_surface numeric,
        rooms integer, floor integer, floor_label text, city text, county text, district text, county_siruta_code integer, uat_siruta_code integer, locality_siruta_code integer,
        street text, latitude double precision, longitude double precision, assigned_to uuid, created_by uuid, internal_notes text, collaboration_opted_out boolean, updated_at timestamptz default now());
      create table public.property_images(organization_id uuid, property_id uuid, url text, storage_path text, position integer, is_primary boolean, created_by uuid);
      create table public.private_listing_imports(organization_id uuid, source text, external_id text, listing_id uuid, property_id uuid, imported_by uuid, consent_at timestamptz);
      create table public.owner_calls(property_id uuid, org uuid, actor uuid, owner jsonb, channel text, source text);
      create function public.attach_import_owner(_p uuid, _o uuid, _a uuid, _owner jsonb, _channel text, _source text) returns void language sql as $$ insert into public.owner_calls values (_p,_o,_a,_owner,_channel,_source) $$;
      create table public.ro_counties(siruta_code integer primary key, name text not null, active boolean not null default true);
      create table public.ro_localities(siruta_code integer primary key, name text not null, type text not null, uat_siruta_code integer not null, county_siruta_code integer not null, active boolean not null default true);
      insert into public.profiles values ('${AGENT}','${ORG}',true,'Agent Test');
      insert into public.ro_counties(siruta_code,name) values (403,'MUNICIPIUL BUCUREŞTI'),(234,'JUDEŢUL ILFOV'),(127,'JUDEŢUL CLUJ'),(350,'JUDEŢUL TIMIŞ'),(109,'JUDEŢUL CONSTANŢA'),(83,'JUDEŢUL BRAŞOV');
      insert into public.ro_localities(siruta_code,name,type,uat_siruta_code,county_siruta_code) values
        (179141,'BUCUREŞTI SECTORUL 1','sector',179132,403),(179196,'BUCUREŞTI SECTORUL 6','sector',179132,403),
        (179258,'CHIAJNA','sat',179249,234),(179276,'ROŞU','sat',179249,234),
        (54984,'CLUJ-NAPOCA','localitate_componenta',54975,127),
        (155252,'TIMIŞOARA','localitate_componenta',155243,350),
        (60428,'CONSTANŢA','localitate_componenta',60419,109),
        (40205,'BRAŞOV','localitate_componenta',40198,83),
        (1001,'VALEA MARE','sat',1000,127),(1003,'VALEA MARE','sat',1002,127),
        (1005,'SATU VECHI','sat',1004,127);
      insert into public.ro_localities(siruta_code,name,type,uat_siruta_code,county_siruta_code,active) values (1006,'SATU VECHI','sat',1004,127,false),(1007,'SATU DESFIINŢAT','sat',1004,127,false);
      create role authenticated; create role anon;
      grant usage on schema public, auth to authenticated, anon;
      create function public.import_private_listing(_listing_id uuid, _property_id uuid, _images jsonb, _consent boolean) returns jsonb language sql as $$ select null::jsonb $$;
      revoke execute on function public.import_private_listing(uuid,uuid,jsonb,boolean) from public;
      grant execute on function public.import_private_listing(uuid,uuid,jsonb,boolean) to authenticated;
      select set_config('test.uid','${AGENT}',false);
    `);
    await db.exec(readFileSync(MIGRATION, "utf8").replace(/--> statement-breakpoint/g, ""));
  });

  it("Chiajna, Ilfov: toate cele trei coduri", async () => {
    expect(await importPlace({ city: "Chiajna", county: "Ilfov", neighborhood: "Militari Residence" })).toEqual({
      city: "Chiajna", county: "Ilfov", district: "Militari Residence", county_siruta_code: 234, uat_siruta_code: 179249, locality_siruta_code: 179258,
    });
  });

  it("București + Sector 6 + Drumul Taberei: codul sectorului, city „Sector 6”, district doar cartierul", async () => {
    expect(await importPlace({ city: "București", county: "București", zone: "Sector 6", neighborhood: "Drumul Taberei" })).toEqual({
      city: "Sector 6", county: "Bucureşti", district: "Drumul Taberei", county_siruta_code: 403, uat_siruta_code: 179132, locality_siruta_code: 179196,
    });
  });

  it("București cu sector, fără cartier: district gol, ca până acum", async () => {
    expect(await importPlace({ city: "București", county: "București", zone: "Sector 1" })).toMatchObject({ city: "Sector 1", district: "", locality_siruta_code: 179141 });
    expect(await importPlace({ city: "București", county: "București", zone: "Sector 1", neighborhood: "Sector 1" })).toMatchObject({ city: "Sector 1", district: "" });
  });

  it("București fără sector: doar județul, textul primit rămâne", async () => {
    expect(await importPlace({ city: "București", county: "București", neighborhood: "Titan" })).toEqual({
      city: "București", county: "Bucureşti", district: "Titan", county_siruta_code: 403, uat_siruta_code: null, locality_siruta_code: null,
    });
    // O zonă care nu este „Sector 1–6” și un sector fără rând în nomenclator nu se ghicesc.
    expect(await importPlace({ city: "București", county: "București", zone: "Ultracentral", neighborhood: "Unirii" })).toMatchObject({ city: "București", district: "Ultracentral, Unirii", uat_siruta_code: null, locality_siruta_code: null });
    expect(await importPlace({ city: "București", county: "București", zone: "Sector 3", neighborhood: "Titan" })).toMatchObject({ city: "București", district: "Sector 3, Titan", county_siruta_code: 403, uat_siruta_code: null, locality_siruta_code: null });
    expect(await importPlace({ city: "București", county: "București", zone: "Sector 7" })).toMatchObject({ city: "București", district: "Sector 7", locality_siruta_code: null });
  });

  it("diacritice diferite (ş/ș, ţ/ț) și fără diacritice: se potrivește", async () => {
    for (const [city, county] of [["Timișoara", "Timiș"], ["Timişoara", "Timiş"], ["Timisoara", "Timis"], ["TIMIȘOARA", "județul Timiș"]] as const) {
      expect(await importPlace({ city, county })).toEqual({ city: "Timişoara", county: "Timiş", district: "", county_siruta_code: 350, uat_siruta_code: 155243, locality_siruta_code: 155252 });
    }
    expect(await importPlace({ city: "Constanța", county: "Constanţa" })).toMatchObject({ city: "Constanţa", county: "Constanţa", locality_siruta_code: 60428 });
    expect(await importPlace({ city: "Roșu", county: "Ilfov" })).toMatchObject({ city: "Roşu", locality_siruta_code: 179276, uat_siruta_code: 179249 });
  });

  it("numele se salvează în forma scrisă de selectorul din formular", async () => {
    const cases: [Place, string, string, string, string][] = [
      [{ city: "Cluj-Napoca", county: "Cluj" }, "CLUJ-NAPOCA", "localitate_componenta", "JUDEŢUL CLUJ", ""],
      [{ city: "Brașov", county: "Brașov" }, "BRAŞOV", "localitate_componenta", "JUDEŢUL BRAŞOV", ""],
      [{ city: "București", county: "București", zone: "Sector 6" }, "BUCUREŞTI SECTORUL 6", "sector", "MUNICIPIUL BUCUREŞTI", ""],
    ];
    for (const [place, rawLocality, type, rawCounty] of cases) {
      const row = await importPlace(place);
      expect(row.city).toBe(displayLocalityName(rawLocality, type));
      expect(row.county).toBe(titleCaseRo(prettyUatName(rawCounty)));
    }
  });

  it("nume repetat în județ, nume inexistent sau localitate inactivă: doar județul, fără eroare", async () => {
    for (const city of ["Valea Mare", "Sat Inventat", "Satu Desființat"]) {
      expect(await importPlace({ city, county: "Cluj", zone: "Centru" })).toEqual({ city, county: "Cluj", district: "Centru", county_siruta_code: 127, uat_siruta_code: null, locality_siruta_code: null });
    }
    // Rândul inactiv cu același nume nu strică potrivirea unică.
    expect(await importPlace({ city: "Satu Vechi", county: "Cluj" })).toMatchObject({ city: "Satu Vechi", locality_siruta_code: 1005, uat_siruta_code: 1004 });
    // Aceeași localitate căutată în alt județ nu se potrivește.
    expect(await importPlace({ city: "Chiajna", county: "Cluj" })).toMatchObject({ city: "Chiajna", county: "Cluj", county_siruta_code: 127, locality_siruta_code: null });
  });

  it("județ necunoscut sau lipsă: textul primit, fără coduri", async () => {
    expect(await importPlace({ city: "Chiajna", county: "Atlantida" })).toEqual({ city: "Chiajna", county: "Atlantida", district: "", county_siruta_code: null, uat_siruta_code: null, locality_siruta_code: null });
    expect(await importPlace({ city: "Chiajna", county: null })).toEqual({ city: "Chiajna", county: null, district: "", county_siruta_code: null, uat_siruta_code: null, locality_siruta_code: null });
    expect(await importPlace({ city: null, county: "Ilfov" })).toEqual({ city: null, county: "Ilfov", district: "", county_siruta_code: 234, uat_siruta_code: null, locality_siruta_code: null });
  });

  it("reimportul aceluiași anunț întoarce proprietatea existentă, neschimbată", async () => {
    const listing = await addListing({ city: "Chiajna", county: "Ilfov" });
    const prop = uuid(++seq);
    await run(listing, prop);
    const snapshot = (await db.query("select * from public.properties where id=$1", [prop])).rows[0];
    const count = async () => (await db.query<{ n: number }>("select count(*)::int as n from public.properties")).rows[0]!.n;
    const before = await count();
    await db.query("update public.listings set city='București', county='București', zone='Sector 6' where id=$1", [listing]);
    expect(await run(listing, uuid(++seq))).toEqual({ propertyId: prop, created: false });
    expect(await count()).toBe(before);
    expect((await db.query("select * from public.properties where id=$1", [prop])).rows[0]).toEqual(snapshot);
  });

  it("acordul, pozele, proprietarul, notele și drepturile rămân la fel; fără coordonate sau stradă", async () => {
    const listing = await addListing({ city: "Chiajna", county: "Ilfov" });
    const prop = uuid(++seq);
    await expect(run(listing, prop, [], false)).rejects.toThrow(/Acordul proprietarului este obligatoriu/);
    await expect(run(listing, prop, [`${uuid(999)}/${prop}/a.jpg`])).rejects.toThrow(/Imagini invalide/);
    await run(listing, prop, [`${ORG}/${prop}/first.jpg`, `${ORG}/${prop}/second.jpg`]);
    const row = (await db.query<{ status: string; assigned_to: string; internal_notes: string; street: string | null; latitude: number | null; longitude: number | null; collaboration_opted_out: boolean }>(
      "select status,assigned_to,internal_notes,street,latitude,longitude,collaboration_opted_out from public.properties where id=$1", [prop])).rows[0]!;
    expect(row).toMatchObject({ status: "draft", assigned_to: AGENT, street: null, latitude: null, longitude: null, collaboration_opted_out: true });
    expect(row.internal_notes).toMatch(/^Anunțul original: https:\/\/www\.anuntul\.ro\/test\nSursă: Anuntul\.ro\nAcordul proprietarului confirmat de Agent Test la \d{2}\.\d{2}\.\d{4} \d{2}:\d{2}:\d{2} \(Europe\/Bucharest\)$/);
    expect((await db.query("select storage_path,position,is_primary from public.property_images where property_id=$1 order by position", [prop])).rows).toEqual([
      { storage_path: `${ORG}/${prop}/first.jpg`, position: 0, is_primary: true },
      { storage_path: `${ORG}/${prop}/second.jpg`, position: 1, is_primary: false },
    ]);
    expect((await db.query("select owner,channel,source from public.owner_calls where property_id=$1", [prop])).rows).toEqual([
      { owner: { phone: "0700000000", name: "Proprietar Test" }, channel: "Hartă", source: "Anuntul.ro" },
    ]);
    const acl = (await db.query<{ definer: boolean; anon: boolean; auth: boolean; path: string[] }>(
      "select prosecdef as definer, has_function_privilege('anon', oid, 'execute') as anon, has_function_privilege('authenticated', oid, 'execute') as auth, proconfig as path from pg_proc where proname='import_private_listing'")).rows;
    expect(acl).toEqual([{ definer: true, anon: false, auth: true, path: ["search_path=public"] }]);
  });
});
