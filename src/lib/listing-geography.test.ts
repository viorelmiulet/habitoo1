import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const migrationPath = "drizzle/migrations/0377_listing_source_geography.sql";
const read = (file: string) => readFileSync(file, "utf8");

const FIXTURE = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE FUNCTION public.ro_normalize_name(_v text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT btrim(regexp_replace(lower(translate(coalesce(_v, ''),
    'ĂÂÎȘŞȚŢăâîșşțţÁÀÄÉÈËÍÏÓÖÚÜÇáàäéèëíïóöúüç', 'AAISSTTaaisstt AAAEEEIIOOUUCaaaeeeiioouuc')), '[^a-z0-9]+', ' ', 'g'), ' ') $$;
CREATE TABLE public.ro_counties(id integer PRIMARY KEY, name text);
CREATE TABLE public.ro_localities(id integer PRIMARY KEY, county_id integer, name text, active boolean DEFAULT true);
CREATE TABLE public.imobiliare_locations(id bigint PRIMARY KEY, depth smallint, name text, name_normalized text,
  county_name text, city_name text, county_normalized text, city_normalized text, is_hidden boolean DEFAULT false);
CREATE TABLE public.listings(id serial PRIMARY KEY, source text, external_id text, title text, is_owner boolean DEFAULT true,
  city text, county text, zone text, neighborhood text, updated_at timestamptz DEFAULT '2020-01-01', UNIQUE(source, external_id));
CREATE FUNCTION public.listings_touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
CREATE TRIGGER listings_touch_updated_at BEFORE UPDATE ON public.listings FOR EACH ROW EXECUTE FUNCTION public.listings_touch_updated_at();
INSERT INTO public.ro_counties VALUES (1,'ILFOV'),(2,'TIMIȘ'),(3,'BUCUREȘTI');
INSERT INTO public.ro_localities VALUES (1,1,'CHIAJNA',true),(2,2,'TIMIȘOARA',true),(3,1,'ROȘU',true);
`;
const NOMENCLATURE = `
INSERT INTO public.imobiliare_locations(id, depth, name, county_name, city_name) VALUES
 (1,3,'Militari','București','Sector 6'),(2,3,'Lujerului','București','Sector 6'),(3,3,'Drumul Taberei','București','Sector 6'),
 (4,3,'Universitate','București','Ultracentral'),(5,3,'Titan','București','Sector 3'),(6,3,'Drumul','București','Sector 1'),
 (7,3,'Chiajna','Județul Ilfov','Chiajna'),(8,3,'Aradului','Județul Timiș','Timișoara'),(9,3,'Periferie','București','București');
UPDATE public.imobiliare_locations SET name_normalized = public.ro_normalize_name(name),
  county_normalized = public.ro_normalize_name(county_name), city_normalized = public.ro_normalize_name(city_name);
`;

type Geo = { city: string | null; county: string | null; zone: string | null; neighborhood: string | null };
type Row = Geo & { source_city: string | null; source_county: string | null; source_zone: string | null; source_neighborhood: string | null };

let db: PGlite;
let seq = 0;

async function insert(input: Partial<Geo> & { title?: string | null }, columns = "city, county, zone, neighborhood, title"): Promise<Row & { id: number }> {
  const { rows } = await db.query<Row & { id: number }>(
    `INSERT INTO listings(source, external_id, ${columns}) VALUES ('olx', $1, $2, $3, $4, $5, $6)
     RETURNING id, city, county, zone, neighborhood, source_city, source_county, source_zone, source_neighborhood`,
    [`t${++seq}`, input.city ?? null, input.county ?? null, input.zone ?? null, input.neighborhood ?? null, input.title ?? null],
  );
  return rows[0]!;
}

/** Re-importul hbsync: upsert pe (source, external_id); noul endpoint trimite și coloanele sursei. */
async function upsert(externalId: string, g: Geo, title: string | null, withSource: boolean): Promise<Row> {
  const cols = withSource
    ? "city, county, zone, neighborhood, title, source_city, source_county, source_zone, source_neighborhood"
    : "city, county, zone, neighborhood, title";
  const values = withSource ? "$2,$3,$4,$5,$6,$2,$3,$4,$5" : "$2,$3,$4,$5,$6";
  const set = cols.split(", ").map((c) => `${c} = EXCLUDED.${c}`).join(", ");
  const { rows } = await db.query<Row>(
    `INSERT INTO listings(source, external_id, ${cols}) VALUES ('olx', $1, ${values})
     ON CONFLICT (source, external_id) DO UPDATE SET ${set}
     RETURNING city, county, zone, neighborhood, source_city, source_county, source_zone, source_neighborhood`,
    [externalId, g.city, g.county, g.zone, g.neighborhood, title],
  );
  return rows[0]!;
}

describe("localizarea anunțurilor de la particulari", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(FIXTURE);
    for (const file of ["0166_private_listing_geography", "0168_private_listing_geography_variable_scope", "0170_private_listing_ambiguous_locality_label"]) {
      await db.exec(read(`drizzle/migrations/${file}.sql`));
    }
    // Anunțuri existente înaintea migrării, cu nomenclatorul încă gol: rămân cu valorile primite.
    await db.exec(`INSERT INTO listings(source, external_id, title, city, county, zone, neighborhood) VALUES
      ('storia','old1','Apartament 2 camere','București','București','Sector 1','Militari'),
      ('storia','old2','Garsonieră','București','București',NULL,'Titan'),
      ('storia','old3','Casă','Chiajna','Ilfov',NULL,'Chiajna'),
      ('storia','old4','Studio Militari Residence','București','București','Sector 6','Roșu'),
      ('storia','old5','Apartament','București','București','Sector 6','Lujerului Metrou');`);
    await db.exec(NOMENCLATURE);
    await db.exec(read(migrationPath));
  });
  afterAll(async () => { await db.close(); });

  it("migrarea aplică regulile anunțurilor existente și păstrează valorile de dinainte", async () => {
    const { rows } = await db.query(
      `SELECT external_id, city, county, zone, neighborhood, source_city, source_county, source_zone, source_neighborhood, updated_at::date::text AS updated
       FROM listings WHERE external_id LIKE 'old%' ORDER BY external_id`);
    expect(rows).toEqual([
      { external_id: "old1", city: "București", county: "București", zone: "Sector 6", neighborhood: "Militari", source_city: "București", source_county: "București", source_zone: "Sector 1", source_neighborhood: "Militari", updated: "2020-01-01" },
      { external_id: "old2", city: "București", county: "București", zone: "Sector 3", neighborhood: "Titan", source_city: "București", source_county: "București", source_zone: null, source_neighborhood: "Titan", updated: "2020-01-01" },
      { external_id: "old3", city: "Chiajna", county: "Ilfov", zone: null, neighborhood: null, source_city: "Chiajna", source_county: "Ilfov", source_zone: null, source_neighborhood: "Chiajna", updated: "2020-01-01" },
      { external_id: "old4", city: "Chiajna", county: "Ilfov", zone: null, neighborhood: "Militari Residence", source_city: "București", source_county: "București", source_zone: "Sector 6", source_neighborhood: "Roșu", updated: "2020-01-01" },
      { external_id: "old5", city: "București", county: "București", zone: "Sector 6", neighborhood: "Lujerului", source_city: "București", source_county: "București", source_zone: "Sector 6", source_neighborhood: "Lujerului Metrou", updated: "2020-01-01" },
    ]);
  });

  it("regula 2: Militari cu „Sector 1” devine Sector 6, iar sectorul lipsă se completează", async () => {
    expect(await insert({ city: "Bucuresti", zone: "Sector 1", neighborhood: "Militari" }))
      .toMatchObject({ city: "București", county: "București", zone: "Sector 6", neighborhood: "Militari", source_zone: "Sector 1", source_city: "Bucuresti" });
    expect(await insert({ city: "București", neighborhood: "titan" })).toMatchObject({ zone: "Sector 3", neighborhood: "Titan", source_zone: null });
  });

  it("regula 2: cartierul din „Ultracentral” sau cartierul lipsă păstrează sectorul sursei", async () => {
    expect(await insert({ city: "București", zone: "Sectorul 3", neighborhood: "Universitate" })).toMatchObject({ zone: "Sector 3", neighborhood: "Universitate" });
    expect(await insert({ city: "București", zone: "Sector 2" })).toMatchObject({ zone: "Sector 2", neighborhood: null });
  });

  it("regula 3: cartier canonic prin cea mai lungă potrivire, urmată de spațiu sau paranteză", async () => {
    expect(await insert({ city: "București", neighborhood: "Lujerului Metrou" })).toMatchObject({ neighborhood: "Lujerului", zone: "Sector 6", source_neighborhood: "Lujerului Metrou" });
    expect(await insert({ city: "București", zone: "Sector 1", neighborhood: "Drumul Taberei (Moghioros Metrou)" })).toMatchObject({ neighborhood: "Drumul Taberei", zone: "Sector 6" });
    expect(await insert({ city: "București", neighborhood: "Drumul Taberei(Parc)" })).toMatchObject({ neighborhood: "Drumul Taberei" });
    expect(await insert({ city: "Timisoara", neighborhood: "Aradului West" })).toMatchObject({ city: "Timișoara", county: "Timiș", neighborhood: "Aradului", zone: null });
  });

  it("regula 3: numele necunoscut și cel din nomenclatorul altei localități rămân neschimbate", async () => {
    expect(await insert({ city: "București", zone: "Sector 4", neighborhood: "Zona Nouă" })).toMatchObject({ neighborhood: "Zona Nouă", zone: "Sector 4" });
    expect(await insert({ city: "București", zone: "Sector 4", neighborhood: "Militari-Roșu" })).toMatchObject({ neighborhood: "Militari-Roșu", zone: "Sector 4" });
    expect(await insert({ city: "București", zone: "Sector 4", neighborhood: "Aradului West" })).toMatchObject({ neighborhood: "Aradului West", zone: "Sector 4" });
    expect(await insert({ city: "București", zone: "Sector 4", neighborhood: "Militarilor" })).toMatchObject({ neighborhood: "Militarilor", zone: "Sector 4" });
  });

  it("regula 4: cartierul identic cu localitatea se golește", async () => {
    expect(await insert({ city: "Chiajna", county: "Ilfov", neighborhood: "chiajna" })).toMatchObject({ city: "Chiajna", neighborhood: null, source_neighborhood: "chiajna" });
    expect(await insert({ city: "București", zone: "Sector 2", neighborhood: "Bucuresti" })).toMatchObject({ neighborhood: null, zone: "Sector 2" });
  });

  it("regula 5: Militari Residence ajunge în Chiajna, Ilfov, fără sector, cu prioritate", async () => {
    const expected = { city: "Chiajna", county: "Ilfov", zone: null, neighborhood: "Militari Residence" };
    expect(await insert({ city: "București", zone: "Sector 6", neighborhood: "Militari", title: "Garsonieră în Militari Residence, mobilată" }))
      .toMatchObject({ ...expected, source_city: "București", source_zone: "Sector 6", source_neighborhood: "Militari" });
    expect(await insert({ city: "București", zone: "Sector 6", neighborhood: "Militari Rezidence" })).toMatchObject(expected);
    expect(await insert({ city: "București", zone: "Sector 6", neighborhood: "Roșu", title: "2 camere MILITARI REZIDENCE" })).toMatchObject(expected);
    expect(await insert({ city: "București", zone: "Sector 6", neighborhood: "Militari", title: "Apartament Militari, rezidențial" }))
      .toMatchObject({ city: "București", zone: "Sector 6", neighborhood: "Militari" });
  });

  it("re-importul păstrează valorile sursei, cu și fără coloanele trimise de endpoint", async () => {
    const raw = { city: "Bucuresti", county: null, zone: "Sector 1", neighborhood: "Militari" };
    for (const withSource of [true, false]) {
      const id = `re-${withSource}`;
      await upsert(id, raw, "Apartament", withSource);
      expect(await upsert(id, raw, "Apartament", withSource)).toEqual({
        city: "București", county: "București", zone: "Sector 6", neighborhood: "Militari",
        source_city: "Bucuresti", source_county: null, source_zone: "Sector 1", source_neighborhood: "Militari",
      });
    }
    // Sursa schimbă doar cartierul: sectorul primit rămâne cel al sursei, nu cel calculat.
    expect(await upsert("re-true", { ...raw, neighborhood: "Titan Parc" }, "Apartament", true)).toMatchObject({
      zone: "Sector 3", neighborhood: "Titan", source_zone: "Sector 1", source_neighborhood: "Titan Parc",
    });
    // Titlul nou mută anunțul în Chiajna fără să piardă ce a trimis sursa.
    expect(await upsert("re-true", raw, "Apartament Militari Residence", true)).toMatchObject({
      city: "Chiajna", county: "Ilfov", zone: null, neighborhood: "Militari Residence",
      source_city: "Bucuresti", source_zone: "Sector 1", source_neighborhood: "Militari",
    });
  });

  it("regulile se refac din coloanele sursei, iar normalizarea veche rămâne neschimbată", async () => {
    const row = await insert({ city: "București", zone: "Sector 1", neighborhood: "Militari" });
    await db.exec(`ALTER TABLE listings DISABLE TRIGGER listings_normalize_geography;
      UPDATE listings SET zone = 'Sector 2', neighborhood = 'Altceva' WHERE id = ${row.id};
      ALTER TABLE listings ENABLE TRIGGER listings_normalize_geography;
      UPDATE listings SET city = city WHERE id = ${row.id};`);
    expect((await db.query("SELECT zone, neighborhood, source_zone FROM listings WHERE id = $1", [row.id])).rows)
      .toEqual([{ zone: "Sector 6", neighborhood: "Militari", source_zone: "Sector 1" }]);
    expect((await db.query("SELECT * FROM normalize_listing_geography('Bucuresti', NULL, 'Sectorul 1', 'Militari')")).rows)
      .toEqual([{ city: "București", county: "București", zone: "Sector 1", neighborhood: "Militari" }]);
    expect((await db.query("SELECT count(*)::integer AS n FROM pg_trigger WHERE tgrelid = 'public.listings'::regclass AND NOT tgisinternal")).rows)
      .toEqual([{ n: 2 }]);
  });
});
