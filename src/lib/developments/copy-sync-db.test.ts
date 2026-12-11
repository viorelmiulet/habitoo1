/**
 * SY1: copiile din ansambluri preiau conținutul originalului.
 * Rulează migrarea reală într-o bază de date locală (PGlite); niciun portal și niciun email nu sunt atinse.
 */
import { afterAll, beforeAll, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORIGINAL = id(40), COPY = id(41), COPY_OF_COPY = id(42), DELETED_COPY = id(43), PLAIN_CLONE = id(44), UNRELATED = id(45);
const AGENT = id(10), COPY_AGENT = id(11);
const migration = () => {
  const dir = "drizzle/migrations";
  const files = readdirSync(dir);
  // SY2 rescrie funcțiile de coadă din SY1: aceleași teste trebuie să treacă și cu ambele migrări aplicate.
  const sy2 = files.find((f) => f.endsWith("_sy2_development_copy_state_sync.sql"));
  return readFileSync(`${dir}/${files.find((f) => f.endsWith("_sy1_development_copy_sync.sql"))}`, "utf8")
    + "\n" + readFileSync(process.env["SY2_SQL"] ?? `${dir}/${sy2}`, "utf8");
};
const row = async (property: string) => (await db.query<Record<string, unknown>>("select * from properties where id=$1", [property])).rows[0]!;
const asAgent = () => db.exec(`reset role; set test.uid='${AGENT}'; set role authenticated;`);
const asSystem = () => db.exec("reset role; set test.uid='';");
const queue = async () => (await db.query<{ copy_id: string; attempts: number; last_error: string | null }>("select copy_id, attempts, last_error from property_copy_sync_queue order by copy_id")).rows;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
create role authenticated; create role anon; create role service_role; create schema auth; create schema cron;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function is_superadmin() returns boolean language sql stable as $$ select false $$;
create table cron.job(jobname text primary key, schedule text, command text);
create function cron.schedule(text, text, text) returns bigint language sql as $$ insert into cron.job values ($1,$2,$3) on conflict do nothing; select 1::bigint $$;
create function cron.unschedule(text) returns boolean language sql as $$ delete from cron.job where jobname=$1; select true $$;
create table audit_logs(id uuid primary key default gen_random_uuid(), organization_id uuid, actor_id uuid, action text not null, entity text, entity_id uuid, old_values jsonb, new_values jsonb, created_at timestamptz not null default now(), created_by uuid);
create table properties(
  id uuid primary key default gen_random_uuid(), organization_id uuid, reference text, external_id text, public_slug text,
  title text, description text, price numeric, rooms int, features text[] default '{}', internal_notes text,
  county text, city text, county_siruta_code int, uat_siruta_code int, locality_siruta_code int, district text, street text, street_number text,
  address text, lat double precision, lng double precision, location_precise boolean default false,
  postal_code text, postal_code_source text, postal_code_resolved_at timestamptz, postal_code_resolved_from text,
  assigned_to uuid, status text default 'active', publish_status text default 'unpublished', published_at timestamptz,
  archived_at timestamptz, archived_by uuid, pre_archive_status text, deleted_at timestamptz, deleted_by uuid, pre_delete_status text,
  development_id uuid, market text, cloned_from_property_id uuid, development_withdrawn_at timestamptz,
  created_at timestamptz default now(), created_by uuid, updated_at timestamptz default now(), updated_by uuid);
grant usage on schema auth to authenticated; grant select, update on properties to authenticated;
alter table properties enable row level security;
-- Agentul vede și editează doar anunțurile lui: copia altui agent nu îi este accesibilă direct.
create policy own_rows on properties for all to authenticated using (assigned_to = auth.uid()) with check (assigned_to = auth.uid());
-- Calea obișnuită spre portaluri: fiecare modificare a unui rând se notează, ca la o editare manuală.
create table portal_updates(property_id uuid, actor uuid);
create function note_portal_update() returns trigger language plpgsql security definer as $$ begin insert into portal_updates values (new.id, auth.uid()); return null; end $$;
create trigger partner_api_enqueue after update on properties for each row execute function note_portal_update();
create table portal_publications(property_id uuid, portal_key text, enabled boolean, promoted boolean);
-- Eșec provocat doar pentru copii, ca să verificăm că originalul rămâne salvat.
create function fail_copy() returns trigger language plpgsql as $$ begin
  if new.cloned_from_property_id is not null and current_setting('test.fail_copy', true) = 'on' then raise exception 'copie indisponibilă'; end if; return new; end $$;
create trigger a_fail_copy before update on properties for each row execute function fail_copy();`);
  await db.exec(migration());
  const base = `organization_id, reference, public_slug, title, description, price, rooms, features, city, county, lat, lng, assigned_to, status, publish_status`;
  await db.exec(`
insert into properties(id, ${base}) values ('${ORIGINAL}', '${id(1)}', 'HB-100', 'apartament-hb-100', 'Apartament', 'Descriere', 100000, 2, '{Balcon}', 'Cluj-Napoca', 'Cluj', 46.77, 23.6, '${AGENT}', 'active', 'published');
insert into properties(id, ${base}, development_id, market, cloned_from_property_id) values
 ('${COPY}', '${id(1)}', 'HB-200', 'apartament-hb-200', 'Apartament', 'Descriere', 100000, 2, '{Balcon}', 'Florești', 'Cluj', 46.74, 23.49, '${COPY_AGENT}', 'reserved', 'published', '${id(30)}', 'primary', '${ORIGINAL}'),
 ('${COPY_OF_COPY}', '${id(1)}', 'HB-300', 'apartament-hb-300', 'Apartament', 'Descriere', 100000, 2, '{Balcon}', 'Apahida', 'Cluj', 46.8, 23.75, '${COPY_AGENT}', 'active', 'unpublished', '${id(31)}', 'primary', '${COPY}'),
 ('${DELETED_COPY}', '${id(1)}', 'HB-400', null, 'Apartament', 'Descriere', 100000, 2, '{Balcon}', 'Florești', 'Cluj', 46.74, 23.49, '${COPY_AGENT}', 'active', 'unpublished', '${id(30)}', 'primary', '${ORIGINAL}');
update properties set deleted_at = now() where id = '${DELETED_COPY}';
insert into properties(id, ${base}, cloned_from_property_id) values ('${PLAIN_CLONE}', '${id(1)}', 'HB-500', null, 'Apartament', 'Descriere', 100000, 2, '{Balcon}', 'Cluj-Napoca', 'Cluj', 46.77, 23.6, '${AGENT}', 'active', 'unpublished', '${ORIGINAL}');
insert into properties(id, ${base}) values ('${UNRELATED}', '${id(1)}', 'HB-600', null, 'Casă', 'Altă descriere', 250000, 5, '{}', 'Cluj-Napoca', 'Cluj', 46.77, 23.6, '${AGENT}', 'active', 'unpublished');
insert into portal_publications values ('${COPY}', 'imobiliare_ro', true, true);
delete from portal_updates; delete from audit_logs; delete from property_copy_sync_queue;`);
});
afterAll(async () => db.close());

const KEPT = ["id", "reference", "public_slug", "development_id", "development_withdrawn_at", "assigned_to", "status", "publish_status", "city", "county", "lat", "lng", "market", "cloned_from_property_id", "organization_id"] as const;
const pick = (r: Record<string, unknown>, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, r[k]]));

it("prețul, titlul, descrierea și o caracteristică ajung în copie, iar ce ține de copie rămâne neschimbat", async () => {
  const before = pick(await row(COPY), KEPT);
  await asAgent();
  await db.query("update properties set price=120000, title='Apartament renovat', description='Descriere nouă', features='{Balcon,Parcare}', updated_by=$1 where id=$2", [AGENT, ORIGINAL]);
  await asSystem();
  const copy = await row(COPY);
  expect(copy).toMatchObject({ price: "120000", title: "Apartament renovat", description: "Descriere nouă", features: ["Balcon", "Parcare"], updated_by: AGENT });
  expect(pick(copy, KEPT)).toEqual(before);
  expect(before).toMatchObject({ id: COPY, reference: "HB-200", public_slug: "apartament-hb-200", development_id: id(30), development_withdrawn_at: null, assigned_to: COPY_AGENT, status: "reserved", publish_status: "published" });
  expect(await queue()).toEqual([]);
});

it("modificarea ajunge și la copia unei copii", async () => {
  expect(await row(COPY_OF_COPY)).toMatchObject({ price: "120000", title: "Apartament renovat", features: ["Balcon", "Parcare"], reference: "HB-300", development_id: id(31), city: "Apahida", status: "active", publish_status: "unpublished" });
});

it("o copie ștearsă, o clonă obișnuită și un anunț fără legătură nu sunt atinse", async () => {
  for (const [property, title, price] of [[DELETED_COPY, "Apartament", "100000"], [PLAIN_CLONE, "Apartament", "100000"], [UNRELATED, "Casă", "250000"]] as const) {
    expect(await row(property)).toMatchObject({ title, price, description: property === UNRELATED ? "Altă descriere" : "Descriere" });
  }
  const touched = (await db.query<{ property_id: string }>("select distinct property_id from portal_updates")).rows.map((r) => r.property_id).sort();
  expect(touched).toEqual([ORIGINAL, COPY, COPY_OF_COPY].sort());
});

it("copia publicată trimite actualizarea pe aceeași cale ca o editare manuală, fără să schimbe selecții sau promovări", async () => {
  const sent = (await db.query<{ actor: string }>("select actor from portal_updates where property_id=$1", [COPY])).rows;
  expect(sent).toEqual([{ actor: AGENT }]);
  expect((await db.query("select * from portal_publications")).rows).toEqual([{ property_id: COPY, portal_key: "imobiliare_ro", enabled: true, promoted: true }]);
});

it("jurnalul de audit arată că modificarea copiei a venit din sincronizare, cu referința originalului și autorul", async () => {
  const { rows } = await db.query<{ actor_id: string; action: string; entity: string; old_values: Record<string, unknown>; new_values: { fields: Record<string, unknown> } & Record<string, unknown> }>(
    "select actor_id, action, entity, old_values, new_values from audit_logs where entity_id=$1", [COPY]);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ actor_id: AGENT, action: "property.synced_from_original", entity: "property",
    new_values: { source: "original_sync", original_id: ORIGINAL, original_reference: "HB-100", copy_reference: "HB-200" } });
  expect(Object.keys(rows[0]!.new_values.fields).sort()).toEqual(["description", "features", "price", "title"]);
  expect(rows[0]!.old_values).toMatchObject({ price: 100000, title: "Apartament" });
});

it("o copie editată manual redevine identică la următoarea modificare a originalului, iar originalul nu se schimbă din cauza copiei", async () => {
  const original = await row(ORIGINAL);
  await db.exec(`update properties set price=99000, title='Titlu scris pe copie', internal_notes='notă pe copie' where id='${COPY}'`);
  expect(await row(ORIGINAL)).toEqual(original);
  expect(await row(COPY)).toMatchObject({ price: "99000", title: "Titlu scris pe copie" });
  // Editarea copiei se duce mai departe doar la copiile ei.
  expect(await row(COPY_OF_COPY)).toMatchObject({ price: "99000", title: "Titlu scris pe copie" });
  await asAgent();
  await db.exec(`update properties set rooms=3 where id='${ORIGINAL}'`);
  await asSystem();
  for (const property of [COPY, COPY_OF_COPY]) expect(await row(property)).toMatchObject({ price: "120000", title: "Apartament renovat", rooms: 3, internal_notes: null });
});

it("schimbarea localizării sau a agentului originalului nu schimbă copia", async () => {
  const before = await row(COPY);
  await db.exec(`delete from portal_updates; delete from audit_logs;
    update properties set city='Turda', county='Cluj', lat=46.57, lng=23.78, district='Centru', street='Republicii', street_number='1', address='Republicii 1', postal_code='401001', location_precise=true,
      assigned_to='${COPY_AGENT}' where id='${ORIGINAL}';`);
  expect(await row(COPY)).toEqual(before);
  expect((await db.query("select * from portal_updates where property_id=$1", [COPY])).rows).toEqual([]);
  expect((await db.query("select * from audit_logs")).rows).toEqual([]);
  await db.exec(`update properties set assigned_to='${AGENT}' where id='${ORIGINAL}'`);
});

it("o coloană nouă din properties intră singură în sincronizare", async () => {
  await db.exec(`alter table properties add column energy_class text; update properties set energy_class='A' where id='${ORIGINAL}'`);
  expect(await row(COPY)).toMatchObject({ energy_class: "A" });
  expect(await row(COPY_OF_COPY)).toMatchObject({ energy_class: "A" });
});

it("dacă actualizarea unei copii eșuează, originalul rămâne salvat, iar copia e actualizată la reîncercare", async () => {
  await db.exec("set test.fail_copy='on'");
  await asAgent();
  await db.exec(`update properties set price=130000 where id='${ORIGINAL}'`);
  await asSystem();
  expect(await row(ORIGINAL)).toMatchObject({ price: "130000" });
  expect(await row(COPY)).toMatchObject({ price: "120000" });
  expect(await queue()).toEqual([{ copy_id: COPY, attempts: 1, last_error: "copie indisponibilă" }]);
  expect((await db.query("select jobname, schedule from cron.job")).rows).toEqual([{ jobname: "property-copy-sync", schedule: "* * * * *" }]);

  // Reîncercarea eșuează din nou: modificarea rămâne în coadă.
  await db.exec("update property_copy_sync_queue set next_attempt_at = now()");
  expect((await db.query<{ n: number }>("select property_copy_sync_tick() n")).rows[0]!.n).toBe(0);
  expect(await queue()).toEqual([{ copy_id: COPY, attempts: 2, last_error: "copie indisponibilă" }]);

  await db.exec("set test.fail_copy='off'; update property_copy_sync_queue set next_attempt_at = now()");
  expect((await db.query<{ n: number }>("select property_copy_sync_tick() n")).rows[0]!.n).toBe(1);
  expect(await row(COPY)).toMatchObject({ price: "130000", reference: "HB-200", assigned_to: COPY_AGENT });
  expect(await row(COPY_OF_COPY)).toMatchObject({ price: "130000" });
  expect(await queue()).toEqual([]);
  expect((await db.query("select * from cron.job")).rows).toEqual([]);
  // Autorul modificării se păstrează și la reîncercare.
  const { rows } = await db.query<{ actor_id: string }>("select actor_id from audit_logs where entity_id=$1 order by created_at desc limit 1", [COPY]);
  expect(rows[0]!.actor_id).toBe(AGENT);
});

it("utilizatorii nu pot porni sincronizarea direct și nu văd coada", async () => {
  await asAgent();
  await expect(db.query("select property_copy_sync_apply($1)", [COPY])).rejects.toThrow(/permission denied/);
  await expect(db.query("select property_copy_sync_tick()")).rejects.toThrow(/permission denied/);
  expect((await db.query("select * from property_copy_sync_queue")).rows).toEqual([]);
  await asSystem();
});

it("HS4a: amplasarea urmează originalul la copiile din ansamblu, ca încadrarea terenului", async () => {
  const sql = readFileSync("drizzle/migrations/0402_hs4a_property_commercial_location.sql", "utf8");
  await db.exec(sql.split("DO $hs4a$")[0] ?? "");
  expect(await row(ORIGINAL)).toMatchObject({ commercial_location: null });
  expect(await row(COPY)).toMatchObject({ commercial_location: null });
  await asAgent();
  await db.query("update properties set commercial_location='Spațiu stradal' where id=$1", [ORIGINAL]);
  await asSystem();
  for (const property of [ORIGINAL, COPY, COPY_OF_COPY]) expect(await row(property)).toMatchObject({ commercial_location: "Spațiu stradal" });
  expect(await row(PLAIN_CLONE)).toMatchObject({ commercial_location: null });
  await db.query("update properties set commercial_location=null where id=$1", [ORIGINAL]);
  for (const property of [ORIGINAL, COPY, COPY_OF_COPY]) expect(await row(property)).toMatchObject({ commercial_location: null });
});
