/**
 * SY6: corecția unică pentru copiile din ansambluri rămase fără original activ.
 * Rulează migrările reale SY1 + SY2 + SY6 într-o bază de date locală (PGlite); niciun portal și niciun email nu sunt atinse.
 */
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SUPERADMIN = id(12), AGENT = id(10), DELETER = id(13);
// Corecția este legată de agenția și ansamblurile reale.
const ORG = "f255a149-456c-48bc-a6d7-6219741cfe0d", OTHER_ORG = id(2);
const MRM_IMOBILIARE = "7e06fedd-2df6-4ab2-adca-7bc170790ed6", MRM = "8ae5bcfa-7599-4842-a916-b63b0c6fc440";
const DELETED_ORIGINAL = id(40), ORPHAN = id(41), ACTIVE_ORIGINAL = id(42), LISTED_WITH_ACTIVE_ORIGINAL = id(43);
const SOURCE_ORIGINAL = id(44), SOURCE_COPY = id(45), DUPLICATE = id(46), OTHER_AGENCY_COPY = id(47), QUIET_ORPHAN = id(48), WRONG_DEVELOPMENT = id(49);
const dir = "drizzle/migrations";
const file = (suffix: string) => readFileSync(`${dir}/${readdirSync(dir).find((f) => f.endsWith(suffix))}`, "utf8");
const migrations = () => [file("_sy1_development_copy_sync.sql"), file("_sy2_development_copy_state_sync.sql")];
const correction = () => readFileSync(process.env["SY6_SQL"] ?? `${dir}/${readdirSync(dir).find((f) => f.endsWith("_sy6_orphan_development_copies.sql"))}`, "utf8");
type Row = Record<string, unknown>;
const row = async (property: string) => (await db.query<Row>("select * from properties where id=$1", [property])).rows[0]!;
const withdrawals = async () => (await db.query<Row>("select property_id, portal_key, reason, status, requested_by from portal_status_withdraw_items order by property_id")).rows;
const audits = async () => (await db.query<Row>("select entity_id, actor_id, action, old_values, new_values from audit_logs order by entity_id")).rows;
const snapshot = async () => ({
  properties: (await db.query("select * from properties order by id")).rows,
  audits: (await db.query("select * from audit_logs order by id")).rows,
  withdrawals: (await db.query("select * from portal_status_withdraw_items order by id")).rows,
  deletions: (await db.query("select * from property_copy_sync_deletions order by copy_id")).rows,
  queue: (await db.query("select * from property_copy_sync_queue")).rows,
  arms: (await db.query("select count(*)::int n from withdraw_arms")).rows,
});

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
create role authenticated; create role anon; create role service_role; create schema auth; create schema cron;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create function is_superadmin() returns boolean language sql stable as $$ select auth.uid() = '${SUPERADMIN}' $$;
create function current_org() returns uuid language sql stable as $$ select '${ORG}'::uuid $$;
create table user_roles(user_id uuid, role text, organization_id uuid);
create table cron.job(jobname text primary key, schedule text, command text);
create function cron.schedule(text, text, text) returns bigint language sql as $$ insert into cron.job values ($1,$2,$3) on conflict do nothing; select 1::bigint $$;
create function cron.unschedule(text) returns boolean language sql as $$ delete from cron.job where jobname=$1; select true $$;
create table audit_logs(id uuid primary key default gen_random_uuid(), organization_id uuid, actor_id uuid, action text not null, entity text, entity_id uuid, old_values jsonb, new_values jsonb, created_at timestamptz not null default clock_timestamp(), created_by uuid);
create type property_status as enum ('draft','active','reserved','negotiation','sold','rented','expired','archived');
create table properties(
  id uuid primary key default gen_random_uuid(), organization_id uuid, reference text, public_slug text, external_id text,
  title text, price numeric, county text, city text, county_siruta_code int, uat_siruta_code int, locality_siruta_code int,
  district text, street text, street_number text, address text, lat double precision, lng double precision, location_precise boolean,
  postal_code text, postal_code_source text, postal_code_resolved_at timestamptz, postal_code_resolved_from text,
  assigned_to uuid, status property_status not null default 'draft', publish_status text not null default 'unpublished', published_at timestamptz,
  archived_at timestamptz, archived_by uuid, pre_archive_status property_status, deleted_at timestamptz, deleted_by uuid, pre_delete_status property_status,
  development_id uuid, market text, cloned_from_property_id uuid, development_withdrawn_at timestamptz,
  created_at timestamptz default now(), created_by uuid, updated_at timestamptz default now(), updated_by uuid);
grant usage on schema auth to authenticated; grant select, update on properties to authenticated;
alter table properties enable row level security;
create policy own_rows on properties for all to authenticated using (assigned_to = auth.uid() or is_superadmin()) with check (true);
-- Garda reală a ștergerii: câmpurile de ștergere se schimbă doar prin acțiunile dedicate.
create function guard_property_soft_delete() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if public.is_superadmin() then return new; end if;
  if coalesce(current_setting('habitoo.property_soft_delete', true), '') = 'on' then return new; end if;
  if new.deleted_at is distinct from old.deleted_at or new.deleted_by is distinct from old.deleted_by or new.pre_delete_status is distinct from old.pre_delete_status then
    raise exception 'Ștergerea și restabilirea anunțurilor se fac doar prin acțiunile dedicate.' using errcode = '42501';
  end if;
  if old.deleted_at is not null and coalesce(auth.jwt()->>'role', '') <> 'service_role' then
    raise exception 'Anunțul este șters și nu mai poate fi modificat.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger properties_guard_soft_delete before update on properties for each row execute function guard_property_soft_delete();
create table portal_publications(organization_id uuid, property_id uuid, portal_key text, enabled boolean, promoted boolean);
create table portal_status_withdraw_items(id uuid primary key default gen_random_uuid(), organization_id uuid, property_id uuid, portal_key text not null, reason text not null, status text not null default 'queued', requested_by uuid, created_at timestamptz default now());
create table publish_jobs(property_id uuid);
create table withdraw_arms(at timestamptz default now());
create function portal_status_withdraw_arm() returns void language sql security definer as $$ insert into withdraw_arms default values $$;
-- Eșec provocat doar pentru copii, ca să verificăm că originalul rămâne salvat.
create function fail_copy() returns trigger language plpgsql as $$ begin
  if new.cloned_from_property_id is not null and current_setting('test.fail_copy', true) = 'on' then raise exception 'copie indisponibilă'; end if; return new; end $$;
create trigger a_fail_copy before update on properties for each row execute function fail_copy();`);
  for (const sql of migrations()) await db.exec(sql);
}, 60000);
afterAll(async () => db.close());

beforeEach(async () => {
  await db.exec(`reset role; set test.fail_copy='off'; set test.uid='';
delete from property_copy_sync_queue; delete from property_copy_sync_deletions; delete from portal_status_withdraw_items; delete from portal_publications;
delete from audit_logs; delete from withdraw_arms; delete from publish_jobs; delete from cron.job; delete from properties;
insert into properties(id, organization_id, reference, title, assigned_to, status, publish_status, development_id, cloned_from_property_id, deleted_at, deleted_by, pre_delete_status) values
 ('${DELETED_ORIGINAL}', '${ORG}', 'HB-1379', 'Apartament', '${AGENT}', 'active', 'published', null, null, '2026-12-01T10:00:00Z', '${DELETER}', 'active'),
 ('${ORPHAN}', '${ORG}', 'HB-1552', 'Apartament', '${AGENT}', 'active', 'published', '${MRM_IMOBILIARE}', '${DELETED_ORIGINAL}', null, null, null),
 ('${QUIET_ORPHAN}', '${ORG}', 'HB-1683', 'Apartament', '${AGENT}', 'reserved', 'published', '${MRM}', '${DELETED_ORIGINAL}', null, null, null),
 ('${WRONG_DEVELOPMENT}', '${ORG}', 'HB-1439', 'Apartament', '${AGENT}', 'active', 'published', '${id(30)}', '${DELETED_ORIGINAL}', null, null, null),
 ('${ACTIVE_ORIGINAL}', '${ORG}', 'HB-1172', 'Apartament', '${AGENT}', 'active', 'published', null, null, null, null, null),
 ('${LISTED_WITH_ACTIVE_ORIGINAL}', '${ORG}', 'HB-1618', 'Apartament', '${AGENT}', 'active', 'published', '${MRM_IMOBILIARE}', '${ACTIVE_ORIGINAL}', null, null, null),
 ('${SOURCE_ORIGINAL}', '${ORG}', 'HB-1126', 'Apartament', '${AGENT}', 'active', 'published', null, null, null, null, null),
 ('${SOURCE_COPY}', '${ORG}', 'HB-1390', 'Apartament', '${AGENT}', 'active', 'published', '${MRM}', '${SOURCE_ORIGINAL}', null, null, null),
 ('${DUPLICATE}', '${ORG}', 'HB-1454', 'Apartament', '${AGENT}', 'active', 'published', '${MRM}', '${SOURCE_COPY}', null, null, null),
 ('${OTHER_AGENCY_COPY}', '${OTHER_ORG}', 'HB-1552', 'Apartament', '${AGENT}', 'active', 'published', '${MRM_IMOBILIARE}', '${DELETED_ORIGINAL}', null, null, null);
insert into portal_publications values
 ('${ORG}', '${ORPHAN}', 'imobiliare_ro', true, true), ('${ORG}', '${ORPHAN}', 'storia', true, false),
 ('${ORG}', '${QUIET_ORPHAN}', 'storia', false, false),
 ('${ORG}', '${LISTED_WITH_ACTIVE_ORIGINAL}', 'storia', true, false), ('${ORG}', '${SOURCE_COPY}', 'storia', true, false),
 ('${ORG}', '${DUPLICATE}', 'storia', true, false), ('${OTHER_ORG}', '${OTHER_AGENCY_COPY}', 'storia', true, false);`);
});

it("copia cu originalul șters este ștearsă reversibil, pusă la retragere și trecută în jurnal cu ambele referințe", async () => {
  await db.exec(correction());
  expect(await row(ORPHAN)).toMatchObject({ deleted_by: DELETER, pre_delete_status: "active", status: "active" });
  expect((await row(ORPHAN))["deleted_at"]).not.toBeNull();
  expect((await withdrawals()).filter((w) => w["property_id"] === ORPHAN)).toEqual([
    { property_id: ORPHAN, portal_key: "__all__", reason: "deleted", status: "queued", requested_by: DELETER },
  ]);
  expect((await audits()).filter((a) => a["entity_id"] === ORPHAN)).toEqual([{
    entity_id: ORPHAN, actor_id: DELETER, action: "property.deleted", old_values: { status: "active", reference: "HB-1552" },
    new_values: { deleted: true, source: "sy6_orphan_copy_correction", reason: "original_deleted", original_id: DELETED_ORIGINAL, original_reference: "HB-1379", copy_reference: "HB-1552" },
  }]);
  // Fără bife active nu e nimic de retras, dar copia e ștearsă și păstrează starea dinainte pentru restaurare.
  expect(await row(QUIET_ORPHAN)).toMatchObject({ pre_delete_status: "reserved", status: "reserved" });
  expect((await row(QUIET_ORPHAN))["deleted_at"]).not.toBeNull();
  expect((await withdrawals()).some((w) => w["property_id"] === QUIET_ORPHAN)).toBe(false);
  // Bifele de portal nu sunt schimbate de corecție: le retrage coada obișnuită.
  expect((await db.query("select count(*)::int n from portal_publications where enabled")).rows).toEqual([{ n: 6 }]);
  expect((await db.query("select * from publish_jobs")).rows).toEqual([]);
});

it("superadminul poate restaura copia ștearsă, iar restaurarea originalului o restaurează ca la sincronizare", async () => {
  await db.exec(correction());
  await db.exec(`set test.uid='${SUPERADMIN}'; set role authenticated;`);
  await db.query("select restore_property($1)", [QUIET_ORPHAN]);
  await db.query("select restore_property($1)", [DELETED_ORIGINAL]);
  await db.exec("reset role; set test.uid='';");
  expect(await row(QUIET_ORPHAN)).toMatchObject({ deleted_at: null, status: "reserved" });
  expect(await row(ORPHAN)).toMatchObject({ deleted_at: null, deleted_by: null, status: "active" });
});

it("copia cu originalul activ rămâne neatinsă, chiar dacă este în listă", async () => {
  const before = await row(LISTED_WITH_ACTIVE_ORIGINAL);
  const other = await row(OTHER_AGENCY_COPY), wrong = await row(WRONG_DEVELOPMENT), original = await row(DELETED_ORIGINAL);
  await db.exec(correction());
  expect(await row(LISTED_WITH_ACTIVE_ORIGINAL)).toEqual(before);
  // Aceeași referință în altă agenție sau în alt ansamblu și originalele nu sunt atinse.
  expect(await row(OTHER_AGENCY_COPY)).toEqual(other);
  expect(await row(WRONG_DEVELOPMENT)).toEqual(wrong);
  expect(await row(DELETED_ORIGINAL)).toEqual(original);
  expect((await audits()).map((a) => a["entity_id"]).sort()).toEqual([ORPHAN, DUPLICATE, QUIET_ORPHAN].sort());
});

it("copia unei copii din același ansamblu este ștearsă, iar copia-sursă rămâne", async () => {
  const source = await row(SOURCE_COPY), sourceOriginal = await row(SOURCE_ORIGINAL);
  await db.exec(correction());
  expect((await row(DUPLICATE))["deleted_at"]).not.toBeNull();
  expect(await row(DUPLICATE)).toMatchObject({ deleted_by: null, pre_delete_status: "active" });
  expect(await row(SOURCE_COPY)).toEqual(source);
  expect(await row(SOURCE_ORIGINAL)).toEqual(sourceOriginal);
  expect((await withdrawals()).filter((w) => w["property_id"] !== ORPHAN)).toEqual([
    { property_id: DUPLICATE, portal_key: "__all__", reason: "deleted", status: "queued", requested_by: null },
  ]);
  expect((await audits()).find((a) => a["entity_id"] === DUPLICATE)).toMatchObject({
    action: "property.deleted",
    new_values: { source: "sy6_orphan_copy_correction", reason: "duplicate_copy", original_reference: "HB-1390", copy_reference: "HB-1454" },
  });
  // Dublura nu se restaurează odată cu sursa ei: doar copiile cu originalul șters sunt legate de restaurarea lui.
  expect((await db.query("select copy_id, original_id from property_copy_sync_deletions order by copy_id")).rows).toEqual([
    { copy_id: ORPHAN, original_id: DELETED_ORIGINAL }, { copy_id: QUIET_ORPHAN, original_id: DELETED_ORIGINAL },
  ]);
});

it("dublura rămâne dacă sursa ei nu mai este o copie activă din același ansamblu", async () => {
  await db.exec(`update properties set development_id='${id(31)}' where id='${SOURCE_COPY}'`);
  const before = await row(DUPLICATE);
  await db.exec(correction());
  expect(await row(DUPLICATE)).toEqual(before);
});

it("a doua rulare nu schimbă nimic", async () => {
  await db.exec(correction());
  const first = await snapshot();
  await db.exec(correction());
  expect(await snapshot()).toEqual(first);
});
