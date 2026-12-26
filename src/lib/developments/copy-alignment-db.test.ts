/**
 * SY7: alinierea unică a copiilor vechi din ansambluri cu originalele lor.
 * Rulează migrările reale (texte per portal, SY1–SY4, SY7) într-o bază de date locală (PGlite) și lucrătorul real al pozelor
 * peste o stocare simulată în memorie. Niciun portal și niciun email nu sunt atinse: cererile rămân rânduri în tabele locale.
 */
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { runCopyImageSync, type CopyImageApplyResult, type CopyImagePlan, type CopyImageSyncPorts } from "./copy-image-sync";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = id(1), AGENT = id(10), COPY_AGENT = id(11), SUPERADMIN = id(12), DEV = id(30);
const PRICE_ORIGINAL = id(40), PRICE_COPY = id(41), SAME_ORIGINAL = id(42), SAME_COPY = id(43), DELETED_ORIGINAL = id(44), ORPHAN_COPY = id(45);
const DELETED_COPY = id(46), PLAIN_CLONE = id(47), PHOTO_ORIGINAL = id(48), PHOTO_COPY = id(49), TEXT_ORIGINAL = id(50), TEXT_COPY = id(51);
const dir = "drizzle/migrations";
const file = (suffix: string) => readFileSync(`${dir}/${readdirSync(dir).find((f) => f.endsWith(suffix))}`, "utf8");
const alignment = () => process.env["SY7_SQL"] ? readFileSync(process.env["SY7_SQL"], "utf8") : file("_sy7_align_development_copies.sql");
const path = (property: string, name: string) => `${ORG}/${property}/${name}`;
type Row = Record<string, unknown>;
let storage: Set<string>;
let failCopies: Set<string>;
let failRemovals: boolean;
let portalUpdates: { organizationId: string; copyId: string; actorId: string }[];
let copyCalls: { from: string; to: string }[];
const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<{ r: T }>(sql, params)).rows[0]!.r;
const ports = (): CopyImageSyncPorts => ({
  claim: async (limit) => (await db.query<{ copy_id: string }>("select copy_id from property_copy_images_claim($1, 120)", [limit])).rows,
  plan: (copyId) => one<CopyImagePlan>("select property_copy_images_plan($1) as r", [copyId]),
  copyFile: async (from, to) => {
    copyCalls.push({ from, to });
    if (failCopies.has(to) || !storage.has(from)) return false;
    storage.add(to); return true;
  },
  apply: (copyId, version, copied, partial) => one<CopyImageApplyResult>("select property_copy_images_apply($1, $2, $3, $4) as r", [copyId, version, copied, partial]),
  fail: async (copyId, error) => { await db.query("select property_copy_images_fail($1, $2)", [copyId, error]); },
  enqueuePortalUpdates: async (organizationId, copyId, actorId) => { portalUpdates.push({ organizationId, copyId, actorId }); },
  claimRemovals: (limit) => one<string[]>("select property_copy_image_removals_claim($1) as r", [limit]),
  removeFiles: async (paths) => { if (failRemovals) throw new Error("stocare indisponibilă"); for (const p of paths) storage.delete(p); },
  finishRemovals: async (paths, ok) => { await db.query("select property_copy_image_removals_finish($1, $2)", [paths, ok]); },
});
const row = async (property: string) => (await db.query<Row>("select * from properties where id=$1", [property])).rows[0]!;
const queue = async () => (await db.query<Row>("select copy_id, kind, original_id, requested_by from property_copy_sync_queue order by copy_id, kind")).rows;
const imageQueue = async () => (await db.query<Row>("select copy_id, original_id from property_copy_image_sync_queue order by copy_id")).rows;
const files = async (property: string) => (await db.query<{ f: string }>("select regexp_replace(storage_path, '^.*/', '') as f from property_images where property_id=$1 order by position, created_at, id", [property])).rows.map((r) => r.f);
const audits = async (property: string) => (await db.query<{ actor_id: string; action: string; old_values: Row; new_values: Row }>("select actor_id, action, old_values, new_values from audit_logs where entity_id=$1 order by created_at", [property])).rows;
const tick = () => db.exec("select property_copy_sync_tick()");
const everything = async () => ({
  properties: (await db.query("select * from properties order by id")).rows,
  images: (await db.query("select * from property_images order by id")).rows,
  texts: (await db.query("select * from property_portal_texts order by property_id, portal_key")).rows,
  selections: (await db.query("select * from portal_publications order by property_id, portal_key")).rows,
  jobs: (await db.query("select * from portal_publish_jobs order by id")).rows,
  audits: (await db.query("select * from audit_logs order by id")).rows,
  queue: await queue(), imageQueue: await imageQueue(),
});
const photo = (property: string, name: string, position: number) =>
  `('${ORG}', '${property}', '${path(property, name)}', '${path(property, name)}', ${position}, 'poza ${name}')`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
create role authenticated; create role anon; create role service_role; create schema auth; create schema cron;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create function is_superadmin() returns boolean language sql stable as $$ select auth.uid() = '${SUPERADMIN}' $$;
create function is_org_admin() returns boolean language sql stable as $$ select false $$;
create function current_org() returns uuid language sql stable as $$ select '${ORG}'::uuid $$;
create table organizations(id uuid primary key); insert into organizations values ('${ORG}');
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
}, 60000);
afterAll(async () => db.close());

beforeEach(async () => {
  storage = new Set(); failCopies = new Set(); failRemovals = false; portalUpdates = []; copyCalls = [];
  // Datele vechi sunt puse fără declanșatoare, ca înainte de introducerea sincronizării: nimic nu s-a aliniat singur.
  await db.exec(`reset role; set test.uid='';
alter table properties disable trigger user; alter table property_images disable trigger user; alter table property_portal_texts disable trigger user;
delete from property_copy_sync_queue; delete from property_copy_image_sync_queue; delete from property_copy_image_removals;
delete from portal_publish_jobs; delete from portal_listings; delete from portal_publications; delete from property_portal_texts;
delete from property_images; delete from audit_logs; delete from kicks; delete from cron.job; delete from properties;
insert into properties(id, organization_id, reference, title, price, city, assigned_to, status, publish_status, development_id, market, cloned_from_property_id, deleted_at, updated_by) values
 ('${PRICE_ORIGINAL}', '${ORG}', 'HB-100', 'Apartament renovat', 120000, 'Cluj-Napoca', '${AGENT}', 'reserved', 'published', null, null, null, null, '${AGENT}'),
 ('${PRICE_COPY}', '${ORG}', 'HB-200', 'Apartament', 100000, 'Florești', '${COPY_AGENT}', 'active', 'published', '${DEV}', 'primary', '${PRICE_ORIGINAL}', null, '${COPY_AGENT}'),
 ('${SAME_ORIGINAL}', '${ORG}', 'HB-101', 'Casă', 250000, 'Cluj-Napoca', '${AGENT}', 'active', 'published', null, null, null, null, '${AGENT}'),
 ('${SAME_COPY}', '${ORG}', 'HB-201', 'Casă', 250000, 'Florești', '${COPY_AGENT}', 'reserved', 'unpublished', '${DEV}', 'primary', '${SAME_ORIGINAL}', null, '${COPY_AGENT}'),
 ('${DELETED_ORIGINAL}', '${ORG}', 'HB-102', 'Teren', 90000, 'Cluj-Napoca', '${AGENT}', 'active', 'published', null, null, null, now(), '${AGENT}'),
 ('${ORPHAN_COPY}', '${ORG}', 'HB-202', 'Teren vechi', 50000, 'Florești', '${COPY_AGENT}', 'active', 'published', '${DEV}', 'primary', '${DELETED_ORIGINAL}', null, '${COPY_AGENT}'),
 ('${DELETED_COPY}', '${ORG}', 'HB-203', 'Apartament vechi', 10, 'Florești', '${COPY_AGENT}', 'active', 'published', '${DEV}', 'primary', '${PRICE_ORIGINAL}', now(), '${COPY_AGENT}'),
 ('${PLAIN_CLONE}', '${ORG}', 'HB-204', 'Clonă obișnuită', 20, 'Cluj-Napoca', '${AGENT}', 'active', 'published', null, null, '${PRICE_ORIGINAL}', null, '${AGENT}'),
 ('${PHOTO_ORIGINAL}', '${ORG}', 'HB-103', 'Studio', 60000, 'Cluj-Napoca', '${AGENT}', 'active', 'published', null, null, null, null, '${AGENT}'),
 ('${PHOTO_COPY}', '${ORG}', 'HB-205', 'Studio', 60000, 'Florești', '${COPY_AGENT}', 'active', 'published', '${DEV}', 'primary', '${PHOTO_ORIGINAL}', null, '${COPY_AGENT}'),
 ('${TEXT_ORIGINAL}', '${ORG}', 'HB-104', 'Vilă', 300000, 'Cluj-Napoca', '${AGENT}', 'active', 'published', null, null, null, null, '${AGENT}'),
 ('${TEXT_COPY}', '${ORG}', 'HB-206', 'Vilă', 300000, 'Florești', '${COPY_AGENT}', 'active', 'published', '${DEV}', 'primary', '${TEXT_ORIGINAL}', null, '${COPY_AGENT}');
insert into property_images(organization_id, property_id, url, storage_path, position, alt) values
 ${[PRICE_ORIGINAL, PRICE_COPY, SAME_ORIGINAL, SAME_COPY, DELETED_ORIGINAL, PLAIN_CLONE, TEXT_ORIGINAL, TEXT_COPY].flatMap((p) => [photo(p, "a.jpg", 0), photo(p, "b.jpg", 1)]).join(",\n ")},
 ${photo(PHOTO_ORIGINAL, "a.jpg", 0)}, ${photo(PHOTO_ORIGINAL, "b.jpg", 1)}, ${photo(PHOTO_ORIGINAL, "c.jpg", 2)},
 ${photo(PHOTO_COPY, "b.jpg", 0)}, ${photo(PHOTO_COPY, "a.jpg", 1)}, ${photo(PHOTO_COPY, "veche.jpg", 2)},
 ${photo(ORPHAN_COPY, "alta.jpg", 0)};
update property_images i set is_primary = (position = 0);
insert into property_portal_texts(organization_id, property_id, portal_key, title, description) values
 ('${ORG}', '${TEXT_ORIGINAL}', 'homezz', 'Titlu pentru HomeZZ', 'Descriere'), ('${ORG}', '${TEXT_ORIGINAL}', 'olx', 'Titlu pentru OLX', null),
 ('${ORG}', '${TEXT_COPY}', 'olx', 'Titlu pentru OLX', null), ('${ORG}', '${TEXT_COPY}', 'romimo', 'Doar pe copie', null),
 ('${ORG}', '${SAME_ORIGINAL}', 'homezz', 'Același text', null), ('${ORG}', '${SAME_COPY}', 'homezz', 'Același text', null);
insert into portal_publications values ('${ORG}', '${PRICE_COPY}', 'homezz', true, true), ('${ORG}', '${TEXT_COPY}', 'homezz', true, false), ('${ORG}', '${TEXT_COPY}', 'olx', true, false);
insert into portal_listings values ('${ORG}', '${PRICE_COPY}', 'homezz', 'published'), ('${ORG}', '${TEXT_COPY}', 'homezz', 'published'), ('${ORG}', '${TEXT_COPY}', 'olx', 'published');
alter table properties enable trigger user; alter table property_images enable trigger user; alter table property_portal_texts enable trigger user;`);
  for (const r of (await db.query<{ storage_path: string }>("select storage_path from property_images")).rows) storage.add(r.storage_path);
});

it("copia cu alt preț intră la coadă și devine identică la câmpurile sincronizate, cu locația, agentul, starea și ansamblul ei", async () => {
  const original = await row(PRICE_ORIGINAL), before = await row(PRICE_COPY);
  await db.exec(alignment());
  // Migrarea doar notează cererea: copia nu e schimbată până la rularea mecanismului existent.
  expect(await row(PRICE_COPY)).toEqual(before);
  expect((await queue()).filter((q) => q["copy_id"] === PRICE_COPY)).toEqual([{ copy_id: PRICE_COPY, kind: "content", original_id: PRICE_ORIGINAL, requested_by: AGENT }]);
  expect((await db.query("select jobname from cron.job")).rows).toEqual([{ jobname: "property-copy-sync" }]);
  await tick();
  expect(await row(PRICE_COPY)).toMatchObject({
    price: "120000", title: "Apartament renovat",
    city: "Florești", assigned_to: COPY_AGENT, status: "active", publish_status: "published", development_id: DEV, market: "primary",
    cloned_from_property_id: PRICE_ORIGINAL, reference: "HB-200",
  });
  expect((await audits(PRICE_COPY)).map((a) => [a.action, a.actor_id, a.new_values["source"], a.new_values["original_reference"], a.old_values, a.new_values["fields"]]))
    .toEqual([["property.synced_from_original", AGENT, "original_sync", "HB-100", { price: 100000, title: "Apartament" }, { price: 120000, title: "Apartament renovat" }]]);
  expect(await row(PRICE_ORIGINAL)).toEqual(original);
  // Alinierea conținutului nu scrie bife și nu cere nimic portalurilor, ca la o modificare obișnuită a originalului.
  expect((await db.query("select property_id, portal_key, enabled, promoted from portal_publications where property_id=$1", [PRICE_COPY])).rows)
    .toEqual([{ property_id: PRICE_COPY, portal_key: "homezz", enabled: true, promoted: true }]);
  expect((await db.query("select 1 from portal_publish_jobs where property_id=$1", [PRICE_COPY])).rows).toEqual([]);
});

it("copia identică, copia cu originalul șters, copia ștearsă și clona obișnuită nu intră la coadă și nu sunt atinse", async () => {
  const before = await Promise.all([SAME_COPY, ORPHAN_COPY, DELETED_COPY, PLAIN_CLONE, DELETED_ORIGINAL].map(row));
  await db.exec(alignment());
  const queued = [...(await queue()), ...(await imageQueue())].map((q) => q["copy_id"]);
  for (const property of [SAME_COPY, ORPHAN_COPY, DELETED_COPY, PLAIN_CLONE]) expect(queued).not.toContain(property);
  expect(queued.sort()).toEqual([PHOTO_COPY, PRICE_COPY, TEXT_COPY].sort());
  await tick(); await runCopyImageSync(ports());
  expect(await Promise.all([SAME_COPY, ORPHAN_COPY, DELETED_COPY, PLAIN_CLONE, DELETED_ORIGINAL].map(row))).toEqual(before);
  expect(await files(ORPHAN_COPY)).toEqual(["alta.jpg"]);
});

it("copia cu alte poze este aliniată de lucrătorul existent: aceleași poze, aceeași ordine, fișiere proprii", async () => {
  const original = (await db.query("select * from property_images where property_id=$1 order by id", [PHOTO_ORIGINAL])).rows;
  await db.exec(alignment());
  expect(await imageQueue()).toEqual([{ copy_id: PHOTO_COPY, original_id: PHOTO_ORIGINAL }]);
  expect((await db.query("select count(*)::int n from kicks")).rows).toEqual([{ n: 1 }]);
  expect(await files(PHOTO_COPY)).toEqual(["b.jpg", "a.jpg", "veche.jpg"]);
  await runCopyImageSync(ports());
  expect(await files(PHOTO_COPY)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
  expect(storage.has(path(PHOTO_COPY, "c.jpg"))).toBe(true);
  expect(storage.has(path(PHOTO_COPY, "veche.jpg"))).toBe(false);
  expect((await db.query("select * from property_images where property_id=$1 order by id", [PHOTO_ORIGINAL])).rows).toEqual(original);
  expect(copyCalls.every((c) => c.to.startsWith(`${ORG}/${PHOTO_COPY}/`))).toBe(true);
  expect((await audits(PHOTO_COPY)).map((a) => [a.action, a.new_values["added"], a.new_values["removed"]])).toEqual([["property.images_synced_from_original", 1, 1]]);
  // O poză scoasă de pe o copie publicată cere o singură actualizare, ca la ștergerea manuală.
  expect(portalUpdates).toEqual([{ organizationId: ORG, copyId: PHOTO_COPY, actorId: AGENT }]);
  expect(await imageQueue()).toEqual([]);
});

it("copia cu alte texte pe portal le preia, cu o singură cerere de actualizare pe portalul publicat cu text schimbat", async () => {
  await db.exec(alignment());
  expect((await queue()).filter((q) => q["copy_id"] === TEXT_COPY)).toEqual([{ copy_id: TEXT_COPY, kind: "texts", original_id: TEXT_ORIGINAL, requested_by: AGENT }]);
  await tick();
  expect((await db.query("select portal_key, title, description from property_portal_texts where property_id=$1 order by portal_key", [TEXT_COPY])).rows).toEqual([
    { portal_key: "homezz", title: "Titlu pentru HomeZZ", description: "Descriere" }, { portal_key: "olx", title: "Titlu pentru OLX", description: null },
  ]);
  expect((await db.query("select portal_key, operation from portal_publish_jobs where property_id=$1 order by portal_key", [TEXT_COPY])).rows)
    .toEqual([{ portal_key: "homezz", operation: "update" }]);
  expect((await db.query("select portal_key from portal_publications where property_id=$1 order by portal_key", [TEXT_COPY])).rows).toEqual([{ portal_key: "homezz" }, { portal_key: "olx" }]);
});

it("cererile de conținut pleacă în loturi de cel mult 25 pe minut, iar o cerere deja aflată în coadă nu este atinsă", async () => {
  await db.exec(`alter table properties disable trigger user;
insert into properties(id, organization_id, reference, title, price, city, assigned_to, status, publish_status, development_id, market, cloned_from_property_id)
select ('00000000-0000-4000-8000-' || lpad((1000 + g)::text, 12, '0'))::uuid, '${ORG}', 'HB-9' || g, 'Altfel', g, 'Florești', '${COPY_AGENT}', 'active', 'published', '${DEV}', 'primary', '${PHOTO_ORIGINAL}'
  from generate_series(1, 30) g;
alter table properties enable trigger user;
insert into property_copy_sync_queue(copy_id, kind, original_id, organization_id, requested_by, attempts, last_error) values ('${PRICE_COPY}', 'content', '${PRICE_ORIGINAL}', '${ORG}', '${COPY_AGENT}', 3, 'eroare veche');`);
  await db.exec(alignment());
  expect((await db.query("select requested_by, attempts, last_error from property_copy_sync_queue where copy_id=$1", [PRICE_COPY])).rows)
    .toEqual([{ requested_by: COPY_AGENT, attempts: 3, last_error: "eroare veche" }]);
  // 31 de cereri noi (30 de copii cu alt conținut și textele unei copii) împart loturile cu cererea veche: cel mult 25 pe minut.
  expect((await db.query("select count(*) filter (where next_attempt_at <= now())::int now, count(*) filter (where next_attempt_at > now())::int later from property_copy_sync_queue where copy_id <> $1", [PRICE_COPY])).rows)
    .toEqual([{ now: 24, later: 7 }]);
  await tick();
  expect((await db.query("select count(*)::int n from property_copy_sync_queue where copy_id <> $1", [PRICE_COPY])).rows).toEqual([{ n: 7 }]);
  expect((await db.query("select jobname from cron.job")).rows).toEqual([{ jobname: "property-copy-sync" }]);
  await db.exec("update property_copy_sync_queue set next_attempt_at = now()");
  await tick();
  expect(await queue()).toEqual([]);
  expect((await db.query("select jobname from cron.job")).rows).toEqual([]);
});

it("a doua rulare nu schimbă cererile în așteptare, iar după aliniere coada rămâne goală", async () => {
  await db.exec(alignment());
  const waiting = { queue: (await db.query("select * from property_copy_sync_queue order by copy_id, kind")).rows, images: (await db.query("select * from property_copy_image_sync_queue order by copy_id")).rows };
  await db.exec(alignment());
  expect({ queue: (await db.query("select * from property_copy_sync_queue order by copy_id, kind")).rows, images: (await db.query("select * from property_copy_image_sync_queue order by copy_id")).rows }).toEqual(waiting);
  await tick(); await runCopyImageSync(ports());
  expect(await queue()).toEqual([]); expect(await imageQueue()).toEqual([]);
  await db.exec("delete from kicks");
  const aligned = await everything();
  await db.exec(alignment());
  expect(await everything()).toEqual(aligned);
  expect((await db.query("select count(*)::int n from kicks")).rows).toEqual([{ n: 0 }]);
  expect((await db.query("select jobname from cron.job")).rows).toEqual([]);
});
