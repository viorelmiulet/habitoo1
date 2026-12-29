/**
 * SV2: baza de probă (PGlite) pentru regula „ce salvează agentul pe o copie nu se mai pierde”.
 * Aceeași schemă de probă ca în testele resincronizării (RS1), cu migrările reale (texte per portal, SY1–SY4, PP1, PP3, RS1),
 * peste care se aplică migrarea SV2 fără rularea recuperării de la final. Numai date inventate; niciun portal nu este atins.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const ORG = id(1), OTHER_ORG = id(2);
const dir = "drizzle/migrations";
const file = (suffix: string) => readFileSync(`${dir}/${readdirSync(dir).find((f) => f.endsWith(suffix))}`, "utf8");
/** Migrarea SV2: fișierul dat prin `SV2_SQL` (schița, înainte de aplicare) sau cel din `drizzle/migrations`. */
export const sv2Sql = () => process.env["SV2_SQL"] ? readFileSync(process.env["SV2_SQL"], "utf8") : file("_sv2_copy_edits.sql");
export const SV2_RECOVERY_MARK = "-- SV2-RECOVERY-RUN";

export async function createSv2Db(): Promise<PGlite> {

  const db = new PGlite();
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
  await db.exec(file("_rs1_development_resync.sql"));

  // Rolurile și agenția, ca în aplicație; coloanele de conținut folosite de teste.
  await db.exec(`
alter table organizations add column status text not null default 'active', add column archived_at timestamptz;
create or replace function is_superadmin() returns boolean language sql stable security definer as $$ select exists(select 1 from user_roles where user_id = auth.uid() and role = 'superadmin') $$;
create or replace function is_org_admin() returns boolean language sql stable security definer as $$ select exists(select 1 from user_roles where user_id = auth.uid() and (role = 'superadmin' or (role = 'agency_admin' and organization_id = current_org()))) $$;
alter table properties add column description text, add column bedrooms integer, add column comfort text, add column balcony boolean not null default false,
  add column utilities text[] not null default '{}', add column storia_auto_renew boolean;
alter table properties enable row level security;
create policy properties_sel on properties for select to authenticated using (is_superadmin() or (deleted_at is null and organization_id = current_org() and (is_org_admin() or assigned_to = auth.uid())));
create policy properties_upd on properties for update to authenticated
  using (is_superadmin() or (organization_id = current_org() and deleted_at is null and (is_org_admin() or assigned_to = auth.uid() or (assigned_to is null and created_by = auth.uid()))))
  with check (is_superadmin() or organization_id = current_org());
grant select on profiles, user_roles, organizations to authenticated;`);
  const sql = sv2Sql();
  const mark = sql.indexOf(SV2_RECOVERY_MARK);
  if (mark < 0) throw new Error("Migrarea SV2 nu are marcajul recuperării.");
  await db.exec(sql.slice(0, mark));
  return db;
}
