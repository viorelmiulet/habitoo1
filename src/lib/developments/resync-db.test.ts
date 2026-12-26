/**
 * RS1: resincronizarea tuturor ansamblurilor (`development_resync`), în modurile „verifică” și „pornește”.
 * Rulează migrările reale (texte per portal, SY1–SY4, PP1, PP3, RS1) într-o bază de date locală (PGlite).
 * Niciun portal și niciun email nu sunt atinse: cererile rămân rânduri în tabele locale.
 */
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = id(1), OTHER_ORG = id(2), AGENT = id(10), OTHER_AGENT = id(11), ADMIN = id(12), OUTSIDER = id(20);
const DEV = id(30), DEV_OTHER_AGENT = id(31), DEV_OTHER_ORG = id(32), DEV_DELETED = id(33);
const PRICE_ORIGINAL = id(40), PRICE_COPY = id(41), DELETED_ORIGINAL = id(42), ORPHAN_COPY = id(43), SAME_ORIGINAL = id(44), SAME_COPY = id(45);
const UNTICKED_COPY = id(46), WITHDRAWN_COPY = id(47), WITHDRAWN_ORPHAN = id(48), COLLEAGUE_COPY = id(49), FOREIGN_ORIGINAL = id(50), FOREIGN_COPY = id(51), GONE_COPY = id(52);
const ERROR_UNIT = id(60), FINE_UNIT = id(61), WITHDRAWN_UNIT = id(62);
const ELIGIBLE = ["homezz", "olx", "storia"];
const BUSY_PORTAL = "O operație este deja în curs pe acest portal.";
const dir = "drizzle/migrations";
const file = (suffix: string) => readFileSync(`${dir}/${readdirSync(dir).find((f) => f.endsWith(suffix))}`, "utf8");
const resync = () => process.env["RS1_SQL"] ? readFileSync(process.env["RS1_SQL"], "utf8") : file("_rs1_development_resync.sql");
type Row = Record<string, unknown>;
type Skipped = { portal: string | null; units: number | null; reason: string; storiaErrors?: boolean };
type Dev = { id: string; name: string; align: { copies: number; content: number; texts: number; images: number }; remove: number; publish: Record<string, number>; storiaRetried: number; skipped: Skipped[] };
type Result = { started: boolean; developments: Dev[] };
async function run(start: boolean, actor = AGENT, org = ORG, allowed: string[] | null = null, eligible = ELIGIBLE) {
  await db.exec("reset role; set test.uid='';");
  const r = await db.query<{ r: Result }>("select development_resync($1,$2,$3,$4,$5) as r", [actor, org, eligible, allowed, start]);
  return r.rows[0]!.r;
}
const row = async (property: string) => (await db.query<Row>("select * from properties where id=$1", [property])).rows[0]!;
const everything = async () => {
  const all: Record<string, unknown[]> = {};
  for (const [table, order] of [["properties", "id"], ["property_images", "id"], ["property_portal_texts", "property_id, portal_key"], ["portal_publications", "property_id, portal_key"],
    ["development_portal_selections", "development_id, portal_key"], ["development_portal_jobs", "id"], ["development_clone_jobs", "id"], ["storia_development_units", "id"],
    ["storia_development_jobs", "id"], ["property_copy_sync_queue", "copy_id, kind"], ["property_copy_image_sync_queue", "copy_id"], ["property_copy_sync_deletions", "copy_id"],
    ["portal_status_withdraw_items", "id"], ["portal_publish_jobs", "id"], ["audit_logs", "id"], ["kicks", "at"], ["publish_arms", "at"], ["cron.job", "jobname"]] as const) {
    all[table] = (await db.query(`select * from ${table} order by ${order}`)).rows;
  }
  return all;
};
const count = async (sql: string, params: unknown[] = []) => (await db.query<{ n: number }>(`select count(*)::int n from ${sql}`, params)).rows[0]!.n;
const mine = (r: Result) => r.developments.find((d) => d.id === DEV)!;
const EXPECTED: Omit<Dev, "id" | "name"> = { align: { copies: 1, content: 1, texts: 1, images: 1 }, remove: 1, publish: { homezz: 1 }, storiaRetried: 1, skipped: [] };

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
create role authenticated; create role anon; create role service_role; create schema auth; create schema cron;
create function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), nullif(current_setting('test.uid', true), ''))::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create function is_superadmin() returns boolean language sql stable as $$ select false $$;
create function is_org_admin() returns boolean language sql stable as $$ select false $$;
create table profiles(id uuid primary key, organization_id uuid);
create function current_org() returns uuid language sql stable security definer as $$ select organization_id from profiles where id = auth.uid() $$;
create table organizations(id uuid primary key); insert into organizations values ('${ORG}'), ('${OTHER_ORG}');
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
  development_id uuid, market text, cloned_from_property_id uuid, development_withdrawn_at timestamptz, for_sale boolean not null default true, for_rent boolean not null default false,
  created_at timestamptz default now(), created_by uuid, updated_at timestamptz default now(), updated_by uuid);
grant usage on schema auth to authenticated; grant select, update on properties to authenticated;
create table portal_publications(organization_id uuid, property_id uuid, portal_key text, enabled boolean, promoted boolean);
-- Coloanele reale ale anunțurilor de portal: „portal” și starea published/updated/withdrawn/error/pending.
create table portal_listings(organization_id uuid, property_id uuid, portal text, status text);
create table portal_status_withdraw_items(id uuid primary key default gen_random_uuid(), organization_id uuid, property_id uuid, portal_key text not null, reason text not null, status text not null default 'queued', requested_by uuid, created_at timestamptz default now());
create function portal_status_withdraw_arm() returns void language sql as $$ select $$;
-- Coada de publicare, cu aceleași funcții ca în aplicație: o cerere „update” pe pereche anunț–portal.
create table portal_publish_jobs(id uuid primary key default gen_random_uuid(), organization_id uuid not null, property_id uuid not null, portal_key text not null, enabled boolean not null,
  sync_existing boolean not null default true, requested_by uuid not null, superadmin boolean not null default false, status text not null default 'queued',
  operation text not null default 'apply', next_attempt_at timestamptz not null default now(), contact_update_requested_by uuid);
create unique index portal_publish_jobs_one_active on portal_publish_jobs(property_id, portal_key) where status in ('queued','running');
create table publish_arms(at timestamptz default now());
create function close_stale_portal_publish_jobs(uuid) returns void language sql as $$ select $$;
create function portal_publish_arm() returns void language sql security definer as $$ insert into publish_arms default values $$;
create function enqueue_portal_contact_update(_org uuid, _property uuid, _portal text, _actor uuid, _superadmin boolean, _next timestamptz) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.portal_publish_jobs (organization_id,property_id,portal_key,enabled,sync_existing,requested_by,superadmin,operation,next_attempt_at)
  values (_org,_property,_portal,true,true,_actor,_superadmin,'update',_next)
  on conflict (property_id,portal_key) where status in ('queued','running') do update set contact_update_requested_by = _actor;
end; $$;
create function start_portal_contact_updates(_org uuid, _actor uuid, _superadmin boolean, _pairs jsonb) returns integer language plpgsql security definer set search_path to 'public' as $$
declare p record; n integer := 0;
begin
  perform public.close_stale_portal_publish_jobs(_org);
  for p in select x.* from jsonb_to_recordset(coalesce(_pairs,'[]')) as x(property_id uuid, portal_key text, next_attempt_at timestamptz)
             join public.properties pr on pr.id = x.property_id and pr.organization_id = _org
  loop
    perform public.enqueue_portal_contact_update(_org, p.property_id, p.portal_key, _actor, _superadmin, coalesce(p.next_attempt_at, now()));
    n := n + 1;
  end loop;
  if n > 0 then perform public.portal_publish_arm(); end if;
  return n;
end; $$;`);
  await db.exec(`
create table property_images(
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, property_id uuid not null references properties(id) on delete cascade,
  url text not null, position integer not null default 0, is_primary boolean not null default false, is_confidential boolean not null default false,
  created_at timestamptz not null default clock_timestamp(), updated_at timestamptz not null default now(), created_by uuid, updated_by uuid,
  include_in_publish boolean not null default true, alt text, width integer, height integer, storage_path text, source_url text, is_floor_plan boolean not null default false);
create unique index property_images_one_floor_plan on property_images(property_id) where is_floor_plan;
create unique index property_images_property_source_url_unique on property_images(property_id, source_url) where source_url is not null;
-- Regulile reale ale pozelor, copiate din baza de date: coperta e prima poză, iar coperta nu poate fi releveu.
create function property_images_sync_primary(_property_id uuid) returns void language sql security definer set search_path to 'public' as $$
  with ranked as (select id, row_number() over (order by position asc nulls last, created_at asc, id asc) = 1 as should_be from public.property_images where property_id = _property_id)
  update public.property_images pi set is_primary = r.should_be from ranked r where r.id = pi.id and pi.is_primary is distinct from r.should_be; $$;
create function property_images_primary_trigger() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if pg_trigger_depth() > 1 then return null; end if;
  if tg_op in ('DELETE','UPDATE') then perform public.property_images_sync_primary(old.property_id); end if;
  if tg_op in ('INSERT','UPDATE') and (tg_op = 'INSERT' or new.property_id is distinct from old.property_id) then perform public.property_images_sync_primary(new.property_id); end if;
  return null;
end $$;
create trigger property_images_primary_first after insert or delete or update of "position", is_primary, property_id on property_images for each row execute function property_images_primary_trigger();
create function property_images_floor_plan_guard() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if new.is_floor_plan and new.is_primary then
    if tg_op = 'INSERT' or not old.is_floor_plan then raise exception 'Poza de copertă nu poate fi marcată ca releveu.' using errcode = '22023'; end if;
    new.is_floor_plan := false;
  end if;
  if new.is_floor_plan and (tg_op = 'INSERT' or not old.is_floor_plan) then
    update public.property_images set is_floor_plan = false where property_id = new.property_id and id <> new.id and is_floor_plan;
  end if;
  return new;
end $$;
create trigger t_property_images_floor_plan before insert or update of is_floor_plan, is_primary on property_images for each row execute function property_images_floor_plan_guard();
create table kicks(at timestamptz default now());
create function development_clone_kick() returns void language sql security definer as $$ insert into kicks default values $$;
`);
  await db.exec(file("_property_portal_texts.sql"));
  const activation = file("_portal_text_activation.sql");
  await db.exec(activation.slice(0, activation.indexOf("DO $migration$")));
  await db.exec(file("_sy1_development_copy_sync.sql"));
  await db.exec(file("_sy2_development_copy_state_sync.sql"));
  await db.exec(file("_sy3_development_copy_image_sync.sql"));
  await db.exec(file("_sy4_development_copy_texts_sync.sql"));
  await db.exec(file("_sy4_copy_texts_listing_fix.sql"));
  // Ansamblurile, operațiile lor și coada Storia: tabele cu coloanele reale folosite de resincronizare; funcțiile sunt cele din migrări.
  await db.exec(`
create function has_role(uuid, text) returns boolean language sql stable security definer as $$ select exists(select 1 from user_roles where user_id = $1 and role = $2) $$;
create table developments(id uuid primary key, organization_id uuid, name text, assigned_to uuid, deleted_at timestamptz);
create function can_access_development(_id uuid, _edit boolean default false) returns boolean language sql stable security definer set search_path to 'public' as $$
 SELECT EXISTS(SELECT 1 FROM public.developments d WHERE d.id=_id AND d.deleted_at IS NULL AND (public.is_superadmin() OR (d.organization_id=public.current_org() AND (public.has_role(auth.uid(),'agency_admin') OR d.assigned_to=auth.uid() OR (NOT _edit AND EXISTS(SELECT 1 FROM public.properties p WHERE p.development_id=d.id AND p.assigned_to=auth.uid() AND p.deleted_at IS NULL))))));
$$;
create function development_parent_only_portals() returns text[] language sql immutable as $$ select array['housera']::text[] $$;
create table development_clone_jobs(id uuid primary key default gen_random_uuid(), development_id uuid, operation text not null default 'clone', status text not null default 'queued');
create table development_portal_selections(development_id uuid, portal_key text, enabled boolean not null default false, primary key(development_id, portal_key));
create table development_portal_jobs(id uuid primary key default gen_random_uuid(), organization_id uuid, development_id uuid, portal_key text, enabled boolean, requested_by uuid,
  property_ids uuid[] not null default '{}', status text not null default 'queued', total integer not null default 0, processed integer not null default 0, changes jsonb, created_at timestamptz default now());
create table development_portal_publications(development_id uuid, organization_id uuid, portal text default 'storia', status text default 'draft', external_uuid text, desired_active boolean default false, unique(development_id, portal));
create table storia_development_units(id uuid primary key default gen_random_uuid(), development_id uuid, property_id uuid, organization_id uuid, transaction_kind text, status text not null default 'queued', unique(property_id, transaction_kind));
create table storia_development_jobs(id uuid primary key default gen_random_uuid(), development_id uuid, unit_id uuid, organization_id uuid, operation text, status text not null default 'queued', requested_by uuid);
create unique index storia_development_job_active on storia_development_jobs(development_id, coalesce(unit_id, '00000000-0000-0000-0000-000000000000'::uuid), operation) where status in ('queued','running');
`);
  const pp1 = file("_pp1_development_portal_jobs_per_portal.sql");
  await db.exec(pp1.slice(pp1.indexOf("CREATE OR REPLACE FUNCTION public.development_portal_busy"), pp1.indexOf("CREATE OR REPLACE FUNCTION public.development_portal_selection_changed")));
  await db.exec(file("_pp3_development_portal_resume_units.sql"));
  await db.exec(resync());
}, 60000);
afterAll(async () => db.close());

beforeEach(async () => {
  // Datele sunt puse fără declanșatoare, ca la copiile rămase în urmă: nimic nu s-a aliniat sau șters singur.
  await db.exec(`reset role; set test.uid='';
alter table properties disable trigger user; alter table property_images disable trigger user; alter table property_portal_texts disable trigger user;
delete from property_copy_sync_queue; delete from property_copy_image_sync_queue; delete from property_copy_image_removals; delete from property_copy_sync_deletions;
delete from portal_publish_jobs; delete from portal_listings; delete from portal_publications; delete from property_portal_texts; delete from portal_status_withdraw_items;
delete from property_images; delete from audit_logs; delete from kicks; delete from publish_arms; delete from cron.job;
delete from storia_development_jobs; delete from storia_development_units; delete from development_portal_jobs; delete from development_clone_jobs;
delete from development_portal_selections; delete from development_portal_publications; delete from properties; delete from developments; delete from profiles; delete from user_roles;
insert into profiles values ('${AGENT}', '${ORG}'), ('${OTHER_AGENT}', '${ORG}'), ('${ADMIN}', '${ORG}'), ('${OUTSIDER}', '${OTHER_ORG}');
insert into user_roles values ('${ADMIN}', 'agency_admin', '${ORG}');
insert into developments(id, organization_id, name, assigned_to, deleted_at) values
 ('${DEV}', '${ORG}', 'MRM', '${AGENT}', null), ('${DEV_OTHER_AGENT}', '${ORG}', 'Renew', '${OTHER_AGENT}', null),
 ('${DEV_OTHER_ORG}', '${OTHER_ORG}', 'Altă agenție', '${OUTSIDER}', null), ('${DEV_DELETED}', '${ORG}', 'Șters', '${AGENT}', now());
insert into properties(id, organization_id, reference, title, price, city, assigned_to, status, publish_status, development_id, market, cloned_from_property_id, deleted_at, development_withdrawn_at, updated_by) values
 ('${PRICE_ORIGINAL}', '${ORG}', 'HB-100', 'Apartament renovat', 120000, 'Cluj-Napoca', '${ADMIN}', 'active', 'published', null, null, null, null, null, '${ADMIN}'),
 ('${PRICE_COPY}', '${ORG}', 'HB-200', 'Apartament', 100000, 'Florești', '${AGENT}', 'active', 'published', '${DEV}', 'primary', '${PRICE_ORIGINAL}', null, null, '${AGENT}'),
 ('${DELETED_ORIGINAL}', '${ORG}', 'HB-101', 'Teren', 90000, 'Cluj-Napoca', '${ADMIN}', 'active', 'published', null, null, null, now(), null, '${ADMIN}'),
 ('${ORPHAN_COPY}', '${ORG}', 'HB-201', 'Teren', 90000, 'Florești', '${AGENT}', 'active', 'published', '${DEV}', 'primary', '${DELETED_ORIGINAL}', null, null, '${AGENT}'),
 ('${SAME_ORIGINAL}', '${ORG}', 'HB-102', 'Casă', 250000, 'Cluj-Napoca', '${ADMIN}', 'active', 'published', null, null, null, null, null, '${ADMIN}'),
 ('${SAME_COPY}', '${ORG}', 'HB-202', 'Casă', 250000, 'Florești', '${AGENT}', 'active', 'published', '${DEV}', 'primary', '${SAME_ORIGINAL}', null, null, '${AGENT}'),
 ('${UNTICKED_COPY}', '${ORG}', 'HB-203', 'Casă', 250000, 'Florești', '${AGENT}', 'reserved', 'published', '${DEV}', 'primary', '${SAME_ORIGINAL}', null, null, '${AGENT}'),
 ('${WITHDRAWN_COPY}', '${ORG}', 'HB-204', 'Casă veche', 10, 'Florești', '${AGENT}', 'active', 'published', '${DEV}', 'primary', '${SAME_ORIGINAL}', null, now(), '${AGENT}'),
 ('${WITHDRAWN_ORPHAN}', '${ORG}', 'HB-205', 'Teren', 90000, 'Florești', '${AGENT}', 'active', 'published', '${DEV}', 'primary', '${DELETED_ORIGINAL}', null, now(), '${AGENT}'),
 ('${GONE_COPY}', '${ORG}', 'HB-206', 'Casă ștearsă', 5, 'Florești', '${AGENT}', 'active', 'published', '${DEV}', 'primary', '${SAME_ORIGINAL}', now(), null, '${AGENT}'),
 ('${COLLEAGUE_COPY}', '${ORG}', 'HB-207', 'Casă a colegului', 1, 'Florești', '${OTHER_AGENT}', 'active', 'published', '${DEV_OTHER_AGENT}', 'primary', '${SAME_ORIGINAL}', null, null, '${OTHER_AGENT}'),
 ('${FOREIGN_ORIGINAL}', '${OTHER_ORG}', 'HB-1', 'Vilă', 300000, 'Iași', '${OUTSIDER}', 'active', 'published', null, null, null, null, null, '${OUTSIDER}'),
 ('${FOREIGN_COPY}', '${OTHER_ORG}', 'HB-2', 'Vilă veche', 2, 'Iași', '${OUTSIDER}', 'active', 'published', '${DEV_OTHER_ORG}', 'primary', '${FOREIGN_ORIGINAL}', null, null, '${OUTSIDER}');
-- Originalul cu alt preț are și o poză și un text per portal pe care copia nu le are.
insert into property_images(organization_id, property_id, url, storage_path, position, alt) values
 ('${ORG}', '${PRICE_ORIGINAL}', '${ORG}/${PRICE_ORIGINAL}/a.jpg', '${ORG}/${PRICE_ORIGINAL}/a.jpg', 0, 'poza a');
update property_images set is_primary = true;
insert into property_portal_texts(organization_id, property_id, portal_key, title, description) values ('${ORG}', '${PRICE_ORIGINAL}', 'homezz', 'Titlu pentru HomeZZ', 'Descriere');
-- La ansamblu sunt bifate HomeZZ și Storia. O singură unitate activă nu are bifa HomeZZ.
insert into development_portal_selections values ('${DEV}', 'homezz', true), ('${DEV}', 'storia', true), ('${DEV}', 'olx', false), ('${DEV}', 'housera', true),
 ('${DEV_OTHER_AGENT}', 'homezz', true), ('${DEV_OTHER_ORG}', 'homezz', true);
insert into portal_publications(organization_id, property_id, portal_key, enabled, promoted) values
 ('${ORG}', '${PRICE_COPY}', 'homezz', true, true), ('${ORG}', '${PRICE_COPY}', 'storia', true, false),
 ('${ORG}', '${SAME_COPY}', 'homezz', true, false), ('${ORG}', '${SAME_COPY}', 'storia', true, false),
 ('${ORG}', '${UNTICKED_COPY}', 'storia', true, false),
 ('${ORG}', '${ORPHAN_COPY}', 'homezz', true, false);
insert into development_portal_publications(development_id, organization_id, portal, status, external_uuid, desired_active) values ('${DEV}', '${ORG}', 'storia', 'published', 'storia-uuid', true);
insert into storia_development_units(id, development_id, property_id, organization_id, transaction_kind, status) values
 ('${ERROR_UNIT}', '${DEV}', '${SAME_COPY}', '${ORG}', 'sale', 'error'), ('${FINE_UNIT}', '${DEV}', '${UNTICKED_COPY}', '${ORG}', 'sale', 'published'),
 ('${WITHDRAWN_UNIT}', '${DEV}', '${WITHDRAWN_COPY}', '${ORG}', 'sale', 'error');
alter table properties enable trigger user; alter table property_images enable trigger user; alter table property_portal_texts enable trigger user;`);
});

it("„verifică” nu schimbă nimic și dă aceleași numere ca „pornește”", async () => {
  const before = await everything();
  const check = await run(false);
  expect(await everything()).toEqual(before);
  expect(check.started).toBe(false);
  expect(check.developments.map((d) => d.id)).toEqual([DEV]);
  expect(mine(check)).toEqual({ id: DEV, name: "MRM", ...EXPECTED });
  const start = await run(true);
  expect(start.started).toBe(true);
  expect(start.developments).toEqual(check.developments);
});

it("„pornește” face exact ce a numărat: aliniere în cozi, operație doar pe portalul lipsă, o cerere Storia și o singură trezire a workerului", async () => {
  const selections = (await everything())["development_portal_selections"];
  const ticks = (await everything())["portal_publications"];
  await run(true);
  // a. doar cereri în cozile existente, cu autorul pornirii; niciun anunț nu a fost actualizat direct.
  expect((await db.query("select copy_id, kind, original_id, requested_by from property_copy_sync_queue order by kind")).rows).toEqual([
    { copy_id: PRICE_COPY, kind: "content", original_id: PRICE_ORIGINAL, requested_by: AGENT },
    { copy_id: PRICE_COPY, kind: "texts", original_id: PRICE_ORIGINAL, requested_by: AGENT },
  ]);
  expect((await db.query("select copy_id, original_id from property_copy_image_sync_queue")).rows).toEqual([{ copy_id: PRICE_COPY, original_id: PRICE_ORIGINAL }]);
  expect(await row(PRICE_COPY)).toMatchObject({ price: "100000", title: "Apartament" });
  // c. o singură operație, pe portalul lipsă, numai pentru unitatea nebifată.
  expect((await db.query("select portal_key, enabled, status, total, requested_by, property_ids, changes from development_portal_jobs")).rows).toEqual([
    { portal_key: "homezz", enabled: true, status: "queued", total: 1, requested_by: AGENT, property_ids: [UNTICKED_COPY], changes: [{ portal_key: "homezz", enabled: true }] },
  ]);
  // d. o singură cerere în coada Storia, pentru unitatea cu eroare.
  expect((await db.query("select development_id, unit_id, operation, status, requested_by from storia_development_jobs")).rows).toEqual([
    { development_id: DEV, unit_id: ERROR_UNIT, operation: "unit", status: "queued", requested_by: AGENT },
  ]);
  // Bifele ansamblului și ale unităților nu sunt scrise de resincronizare.
  const after = await everything();
  expect(after["development_portal_selections"]).toEqual(selections);
  expect(after["portal_publications"]).toEqual(ticks);
  expect(after["portal_publish_jobs"]).toEqual([]);
  // Pornirile sunt grupate: workerul ansamblurilor o singură dată, la fel programările cozilor.
  expect(after["kicks"]).toHaveLength(1);
  expect(after["publish_arms"]).toHaveLength(1);
  expect((await db.query("select jobname from cron.job")).rows).toEqual([{ jobname: "property-copy-sync" }]);
  // Mecanismul existent aliniază apoi copia, păstrându-i locația și agentul.
  await db.exec("select property_copy_sync_tick()");
  expect(await row(PRICE_COPY)).toMatchObject({ price: "120000", title: "Apartament renovat", city: "Florești", assigned_to: AGENT, development_id: DEV });
});

it("originalul șters: copia este ștearsă reversibil și pusă la retragere; originalul activ: copia rămâne", async () => {
  const kept = [await row(SAME_COPY), await row(UNTICKED_COPY), await row(PRICE_ORIGINAL), await row(SAME_ORIGINAL), await row(DELETED_ORIGINAL)];
  await run(true);
  const orphan = await row(ORPHAN_COPY);
  expect(orphan["deleted_at"]).not.toBeNull();
  expect(orphan).toMatchObject({ deleted_by: AGENT, pre_delete_status: "active", status: "active", development_id: DEV });
  expect((await db.query("select property_id, portal_key, reason, status, requested_by from portal_status_withdraw_items")).rows).toEqual([
    { property_id: ORPHAN_COPY, portal_key: "__all__", reason: "deleted", status: "queued", requested_by: AGENT },
  ]);
  expect((await db.query("select copy_id, original_id from property_copy_sync_deletions")).rows).toEqual([{ copy_id: ORPHAN_COPY, original_id: DELETED_ORIGINAL }]);
  expect((await db.query("select actor_id, action, new_values from audit_logs where entity_id=$1", [ORPHAN_COPY])).rows).toEqual([{
    actor_id: AGENT, action: "property.deleted",
    new_values: { deleted: true, source: "development_resync", reason: "original_deleted", original_id: DELETED_ORIGINAL, original_reference: "HB-101", copy_reference: "HB-201" },
  }]);
  expect([await row(SAME_COPY), await row(UNTICKED_COPY), await row(PRICE_ORIGINAL), await row(SAME_ORIGINAL), await row(DELETED_ORIGINAL)]).toEqual(kept);
  // Nimic nu este șters definitiv.
  expect(await count("properties")).toBe(13);
});

it("unitățile retrase manual și copiile deja șterse nu sunt atinse și nu sunt numărate", async () => {
  const before = [await row(WITHDRAWN_COPY), await row(WITHDRAWN_ORPHAN), await row(GONE_COPY)];
  const result = mine(await run(true));
  expect(result).toMatchObject(EXPECTED);
  expect([await row(WITHDRAWN_COPY), await row(WITHDRAWN_ORPHAN), await row(GONE_COPY)]).toEqual(before);
  const untouched = [WITHDRAWN_COPY, WITHDRAWN_ORPHAN, GONE_COPY];
  expect(await count("property_copy_sync_queue where copy_id = any($1)", [untouched])).toBe(0);
  expect(await count("property_copy_image_sync_queue where copy_id = any($1)", [untouched])).toBe(0);
  expect(await count("portal_status_withdraw_items where property_id = any($1)", [untouched])).toBe(0);
  expect(await count("development_portal_jobs where property_ids && $1", [untouched])).toBe(0);
  expect(await count("storia_development_jobs where unit_id = $1", [WITHDRAWN_UNIT])).toBe(0);
  expect(await count("audit_logs where entity_id = any($1)", [untouched])).toBe(0);
});

it("portalul ocupat este sărit și raportat, iar restul ansamblului merge mai departe", async () => {
  await db.query("insert into development_portal_jobs(organization_id, development_id, portal_key, enabled, requested_by, status, changes) values ($1,$2,'homezz',false,$3,'running',$4)",
    [ORG, DEV, ADMIN, JSON.stringify([{ portal_key: "homezz", enabled: false }])]);
  const check = mine(await run(false));
  expect(check).toMatchObject({ ...EXPECTED, publish: {}, skipped: [{ portal: "homezz", units: 1, reason: BUSY_PORTAL }] });
  expect(mine(await run(true))).toEqual(check);
  expect(await count("development_portal_jobs")).toBe(1);
  expect(await count("property_copy_sync_queue")).toBe(2);
  expect(await count("storia_development_jobs")).toBe(1);
  expect((await row(ORPHAN_COPY))["deleted_at"]).not.toBeNull();
});

it("Storia ocupat sare și unitățile cu eroare; ansamblul cu o operație pe unități este sărit întreg", async () => {
  await db.query("insert into development_portal_jobs(organization_id, development_id, portal_key, enabled, requested_by, status) values ($1,$2,'storia',true,$3,'queued')", [ORG, DEV, ADMIN]);
  const busy = mine(await run(true));
  expect(busy.storiaRetried).toBe(0);
  expect(busy.publish).toEqual({ homezz: 1 });
  expect(busy.skipped).toEqual([{ portal: "storia", units: 1, reason: BUSY_PORTAL, storiaErrors: true }]);
  expect(await count("storia_development_jobs")).toBe(0);

  await db.query("insert into development_clone_jobs(development_id, operation, status) values ($1,'withdraw','running')", [DEV]);
  const before = await everything();
  const whole = mine(await run(true));
  expect(whole).toEqual({ id: DEV, name: "MRM", align: { copies: 0, content: 0, texts: 0, images: 0 }, remove: 0, publish: {}, storiaRetried: 0,
    skipped: [{ portal: null, units: null, reason: "O operație pe unități este deja în curs pentru acest ansamblu." }] });
  expect(await everything()).toEqual(before);
  // O alocare în curs (operation = 'clone') nu blochează resincronizarea.
  await db.query("update development_clone_jobs set operation='clone'");
  expect(mine(await run(false)).skipped.some((s) => s.portal === null)).toBe(false);
});

it("a doua pornire, cât prima încă lucrează, nu creează dubluri", async () => {
  await run(true);
  const before = await everything();
  const second = mine(await run(true));
  expect(second).toEqual({ id: DEV, name: "MRM", align: { copies: 0, content: 0, texts: 0, images: 0 }, remove: 0, publish: {}, storiaRetried: 0,
    skipped: [{ portal: "homezz", units: 1, reason: BUSY_PORTAL }] });
  expect(await everything()).toEqual(before);
  expect(mine(await run(false))).toEqual(second);
});

it("alt agent sau altă agenție: fără acces la ansamblurile altora", async () => {
  // Colegul vede doar ansamblul lui; administratorul, toate ansamblurile neșterse ale agenției.
  expect((await run(false, OTHER_AGENT)).developments.map((d) => d.id)).toEqual([DEV_OTHER_AGENT]);
  expect((await run(false, ADMIN)).developments.map((d) => d.name)).toEqual(["MRM", "Renew"]);
  // Utilizatorul altei agenții nu ajunge la ansamblurile acestei agenții nici dacă îi dă id-ul.
  expect((await run(true, OUTSIDER, ORG)).developments).toEqual([]);
  expect((await run(false, OUTSIDER, OTHER_ORG)).developments.map((d) => d.id)).toEqual([DEV_OTHER_ORG]);
  // Agentul nu poate lucra pe agenția altcuiva.
  expect((await run(true, AGENT, OTHER_ORG)).developments).toEqual([]);
  await expect(run(true, null as unknown as string)).rejects.toThrow("Nu ai drepturi să resincronizezi ansamblurile.");
  expect(await count("property_copy_sync_queue")).toBe(0);
  expect(await count("development_portal_jobs")).toBe(0);
  // Pornirea agentului nu atinge copiile din ansamblul colegului sau din altă agenție.
  await run(true);
  expect(await count("property_copy_sync_queue where copy_id = any($1)", [[COLLEAGUE_COPY, FOREIGN_COPY]])).toBe(0);
  expect(await count("development_portal_jobs where development_id <> $1", [DEV])).toBe(0);
  // Funcția nu poate fi apelată din browser.
  const acl = (await db.query("select has_function_privilege('authenticated','public.development_resync(uuid,uuid,text[],text[],boolean)','execute') a, has_function_privilege('anon','public.development_resync(uuid,uuid,text[],text[],boolean)','execute') b, has_function_privilege('service_role','public.development_resync(uuid,uuid,text[],text[],boolean)','execute') c")).rows[0];
  expect(acl).toEqual({ a: false, b: false, c: true });
});

it("portalul nepermis agentului sau neeligibil este sărit; portalul doar cu ansamblu și cel nebifat nu apar deloc", async () => {
  const restricted = mine(await run(true, AGENT, ORG, ["olx"]));
  expect(restricted.publish).toEqual({});
  expect(restricted.storiaRetried).toBe(0);
  expect(restricted.skipped).toEqual([
    { portal: "homezz", units: 1, reason: "Nepermis de administrator" },
    { portal: "storia", units: 1, reason: "Nepermis de administrator", storiaErrors: true },
  ]);
  expect(await count("development_portal_jobs")).toBe(0);
  expect(await count("storia_development_jobs")).toBe(0);
  const ineligible = mine(await run(false, ADMIN, ORG, null, ["storia"]));
  expect(ineligible.skipped).toEqual([{ portal: "homezz", units: 1, reason: "Portalul nu este eligibil pentru ansamblu." }]);
  expect(ineligible.storiaRetried).toBe(1);
});

it("erorile Storia se reiau numai pentru unități bifate și active, cât ansamblul este publicat pe Storia", async () => {
  await db.exec("alter table properties disable trigger user");
  // Unitate cu eroare, dar vândută; alta cu eroare, dar nebifată pe Storia: niciuna nu se reia.
  await db.query("insert into properties(id, organization_id, reference, title, price, status, development_id, cloned_from_property_id) values ($1,$2,'HB-300','Casă',250000,'sold',$3,$4), ($5,$2,'HB-301','Casă',250000,'active',$3,$4)",
    [id(70), ORG, DEV, SAME_ORIGINAL, id(71)]);
  await db.exec("alter table properties enable trigger user");
  await db.query("insert into portal_publications(organization_id, property_id, portal_key, enabled, promoted) values ($1,$2,'storia',true,false), ($1,$2,'homezz',true,false), ($1,$3,'homezz',true,false), ($1,$3,'storia',false,false)", [ORG, id(70), id(71)]);
  await db.query("insert into storia_development_units(development_id, property_id, organization_id, transaction_kind, status) values ($1,$2,$3,'sale','error'), ($1,$4,$3,'sale','error')", [DEV, id(70), ORG, id(71)]);
  const check = mine(await run(false));
  expect(check.storiaRetried).toBe(1);
  // Unitatea nebifată pe Storia intră la publicare prin reluarea obișnuită a portalului, nu la erori.
  expect(check.publish).toEqual({ homezz: 1, storia: 1 });
  await db.query("update development_portal_publications set status='pending' where development_id=$1", [DEV]);
  const unpublished = mine(await run(true));
  expect(unpublished.storiaRetried).toBe(0);
  expect(unpublished.skipped).toEqual([{ portal: "storia", units: 1, reason: "Ansamblul nu este publicat pe Storia.", storiaErrors: true }]);
  expect(await count("storia_development_jobs")).toBe(0);
});
