/**
 * SY2: copiile din ansambluri preiau starea originalului (status, publicare, arhivare, ștergere).
 * Rulează migrările reale SY1 + SY2 într-o bază de date locală (PGlite); niciun portal și niciun email nu sunt atinse.
 */
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = id(1), AGENT = id(10), COPY_AGENT = id(11), SUPERADMIN = id(12);
const ORIGINAL = id(40), COPY = id(41), COPY_OF_COPY = id(42), WITHDRAWN_COPY = id(43), PLAIN_CLONE = id(44), UNRELATED = id(45), MANUAL_COPY = id(46);
const migrations = () => {
  const dir = "drizzle/migrations";
  const files = readdirSync(dir);
  const sy1 = readFileSync(`${dir}/${files.find((f) => f.endsWith("_sy1_development_copy_sync.sql"))}`, "utf8");
  const sy2 = readFileSync(process.env["SY2_SQL"] ?? `${dir}/${files.find((f) => f.endsWith("_sy2_development_copy_state_sync.sql"))}`, "utf8");
  return [sy1, sy2];
};
type Row = Record<string, unknown>;
const row = async (property: string) => (await db.query<Row>("select * from properties where id=$1", [property])).rows[0]!;
const as = (uid: string) => db.exec(`reset role; set test.uid='${uid}'; set role authenticated;`);
const asSystem = () => db.exec("reset role; set test.uid='';");
const queue = async () => (await db.query<Row>("select copy_id, kind, attempts, last_error, state from property_copy_sync_queue order by copy_id")).rows;
const withdrawals = async () => (await db.query<Row>("select property_id, portal_key, reason, status, requested_by from portal_status_withdraw_items order by property_id, reason")).rows;
const audits = async (property: string) => (await db.query<{ actor_id: string; action: string; old_values: Row; new_values: Row }>("select actor_id, action, old_values, new_values from audit_logs where entity_id=$1 order by created_at, action", [property])).rows;
const STATE = ["status", "publish_status", "archived_at", "archived_by", "pre_archive_status", "deleted_at", "deleted_by", "pre_delete_status"] as const;
const pick = (r: Row, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, r[k]]));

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
});
afterAll(async () => db.close());

beforeEach(async () => {
  await asSystem();
  await db.exec(`set test.fail_copy='off'; set test.uid='${SUPERADMIN}';
delete from property_copy_sync_queue; delete from property_copy_sync_deletions; delete from portal_status_withdraw_items; delete from portal_publications;
delete from audit_logs; delete from withdraw_arms; delete from publish_jobs; delete from cron.job; delete from properties;
insert into properties(id, organization_id, reference, title, price, city, assigned_to, status, publish_status, published_at, development_id, market, cloned_from_property_id) values
 ('${ORIGINAL}', '${ORG}', 'HB-100', 'Apartament', 100000, 'Cluj-Napoca', '${AGENT}', 'active', 'published', now(), null, null, null),
 ('${COPY}', '${ORG}', 'HB-200', 'Apartament', 100000, 'Florești', '${COPY_AGENT}', 'active', 'published', now(), '${id(30)}', 'primary', '${ORIGINAL}'),
 ('${COPY_OF_COPY}', '${ORG}', 'HB-300', 'Apartament', 100000, 'Apahida', '${COPY_AGENT}', 'active', 'published', now(), '${id(31)}', 'primary', '${COPY}'),
 ('${WITHDRAWN_COPY}', '${ORG}', 'HB-400', 'Apartament', 100000, 'Florești', '${COPY_AGENT}', 'active', 'published', now(), '${id(30)}', 'primary', '${ORIGINAL}'),
 ('${MANUAL_COPY}', '${ORG}', 'HB-700', 'Apartament', 100000, 'Florești', '${COPY_AGENT}', 'active', 'published', now(), '${id(32)}', 'primary', '${ORIGINAL}'),
 ('${PLAIN_CLONE}', '${ORG}', 'HB-500', 'Apartament', 100000, 'Cluj-Napoca', '${AGENT}', 'active', 'published', now(), null, null, '${ORIGINAL}'),
 ('${UNRELATED}', '${ORG}', 'HB-600', 'Casă', 250000, 'Cluj-Napoca', '${AGENT}', 'active', 'published', now(), null, null, null);
update properties set development_withdrawn_at = '2026-12-01T10:00:00Z' where id = '${WITHDRAWN_COPY}';
insert into portal_publications values ('${ORG}', '${COPY}', 'imobiliare_ro', true, true), ('${ORG}', '${COPY}', 'storia', true, false), ('${ORG}', '${COPY_OF_COPY}', 'imobiliare_ro', false, false);
set test.uid='';`);
});

it("rezervat, apoi vândut, ajunge în copie și cere aceleași retrageri ca la o schimbare manuală", async () => {
  await as(AGENT);
  await db.exec(`update properties set status='reserved' where id='${ORIGINAL}'`);
  await asSystem();
  expect(await row(COPY)).toMatchObject({ status: "reserved", publish_status: "published", updated_by: AGENT });
  expect(await withdrawals()).toEqual([]);
  await as(AGENT);
  await db.exec(`update properties set status='sold' where id='${ORIGINAL}'`);
  await asSystem();
  expect(await row(COPY)).toMatchObject({ status: "sold", reference: "HB-200", assigned_to: COPY_AGENT, development_id: id(30), city: "Florești", price: "100000" });
  // Retragerea intră pe coada existentă, pentru toate portalurile bifate ale copiei; copiile fără portaluri nu cer nimic.
  expect(await withdrawals()).toEqual([{ property_id: COPY, portal_key: "__all__", reason: "status_sold", status: "queued", requested_by: AGENT }]);
  expect((await db.query("select * from withdraw_arms")).rows).toHaveLength(1);
  // Selecțiile și promovările copiei rămân cum erau: le schimbă doar retragerea propriu-zisă.
  expect((await db.query("select portal_key, enabled, promoted from portal_publications where property_id=$1 order by portal_key", [COPY])).rows)
    .toEqual([{ portal_key: "imobiliare_ro", enabled: true, promoted: true }, { portal_key: "storia", enabled: true, promoted: false }]);
  expect(await queue()).toEqual([]);
});

it("revenirea pe activ schimbă statusul copiei fără nicio republicare", async () => {
  await db.exec(`update properties set status='sold' where id='${ORIGINAL}'; delete from portal_status_withdraw_items; delete from withdraw_arms;
    update portal_publications set enabled=false where property_id='${COPY}';`);
  await as(AGENT);
  await db.exec(`update properties set status='active' where id='${ORIGINAL}'`);
  await asSystem();
  expect(await row(COPY)).toMatchObject({ status: "active" });
  expect(await withdrawals()).toEqual([]);
  expect((await db.query("select * from publish_jobs")).rows).toEqual([]);
  expect((await db.query("select enabled from portal_publications where property_id=$1", [COPY])).rows).toEqual([{ enabled: false }, { enabled: false }]);
});

it("nepublicarea originalului face copia nepublicată; republicarea lui nu republică copia", async () => {
  await as(AGENT);
  await db.exec(`update properties set publish_status='unpublished' where id='${ORIGINAL}'`);
  await asSystem();
  expect(await row(COPY)).toMatchObject({ publish_status: "unpublished", status: "active" });
  expect(await row(COPY_OF_COPY)).toMatchObject({ publish_status: "unpublished" });
  await as(AGENT);
  await db.exec(`update properties set publish_status='published', published_at=now() where id='${ORIGINAL}'`);
  await asSystem();
  expect(await row(COPY)).toMatchObject({ publish_status: "unpublished" });
  expect(await row(COPY_OF_COPY)).toMatchObject({ publish_status: "unpublished" });
  expect((await db.query("select * from publish_jobs")).rows).toEqual([]);
  expect(await queue()).toEqual([]);
});

it("arhivarea și dezarhivarea originalului se regăsesc în copie", async () => {
  await db.exec(`update properties set status='reserved' where id='${COPY}'`);
  await db.exec(`delete from audit_logs`);
  // Arhivarea obișnuită scrie cu clientul de serviciu: autorul vine din archived_by.
  await db.exec(`update properties set status='archived', archived_at=now(), archived_by='${AGENT}', pre_archive_status='active' where id='${ORIGINAL}'`);
  const archived = await row(COPY);
  expect(archived).toMatchObject({ status: "archived", archived_by: AGENT, pre_archive_status: "reserved" });
  expect(archived["archived_at"]).not.toBeNull();
  expect(await withdrawals()).toEqual([{ property_id: COPY, portal_key: "__all__", reason: "archived", status: "queued", requested_by: AGENT }]);
  await db.exec(`update properties set status='active', archived_at=null, archived_by=null, pre_archive_status=null where id='${ORIGINAL}'`);
  expect(await row(COPY)).toMatchObject({ status: "active", archived_at: null, archived_by: null, pre_archive_status: null });
  expect((await db.query("select * from publish_jobs")).rows).toEqual([]);
  expect(await row(COPY_OF_COPY)).toMatchObject({ status: "active", archived_at: null });
});

it("ștergerea originalului șterge copia; restaurarea restaurează doar copia ștearsă de sincronizare", async () => {
  // O copie scoasă manual din ansamblu înainte: nu mai e atinsă.
  await as(COPY_AGENT);
  await db.query("select delete_property($1)", [MANUAL_COPY]);
  const manual = await row(MANUAL_COPY);
  await as(AGENT);
  await db.query("select delete_property($1)", [ORIGINAL]);
  await asSystem();
  for (const property of [ORIGINAL, COPY, COPY_OF_COPY, WITHDRAWN_COPY]) {
    const r = await row(property);
    expect(r["deleted_at"]).not.toBeNull();
    expect(r).toMatchObject({ deleted_by: AGENT, pre_delete_status: "active", status: "active" });
  }
  expect(await row(MANUAL_COPY)).toEqual(manual);
  expect(await withdrawals()).toEqual([{ property_id: COPY, portal_key: "__all__", reason: "deleted", status: "queued", requested_by: AGENT }]);
  expect((await audits(COPY)).map((a) => [a.action, a.actor_id, a.new_values["source"], a.new_values["original_reference"]]))
    .toEqual([["property.deleted", AGENT, "original_sync", "HB-100"]]);
  expect((await audits(ORIGINAL)).map((a) => [a.action, a.new_values])).toEqual([["property.deleted", { deleted: true }]]);

  await db.exec("delete from portal_status_withdraw_items");
  await as(SUPERADMIN);
  await db.query("select restore_property($1)", [ORIGINAL]);
  await asSystem();
  for (const property of [ORIGINAL, COPY, COPY_OF_COPY, WITHDRAWN_COPY]) {
    expect(await row(property)).toMatchObject({ deleted_at: null, deleted_by: null, pre_delete_status: null, status: "active" });
  }
  expect((await row(MANUAL_COPY))["deleted_at"]).not.toBeNull();
  expect((await db.query("select * from property_copy_sync_deletions")).rows).toEqual([]);
  expect((await db.query("select * from publish_jobs")).rows).toEqual([]);
  expect(await withdrawals()).toEqual([]);
  expect((await audits(COPY)).at(-1)).toMatchObject({ action: "property.restored", actor_id: SUPERADMIN, new_values: { source: "original_sync", original_reference: "HB-100" } });
});

it("o copie ștearsă de sincronizare, restaurată și scoasă apoi manual nu mai e restaurată", async () => {
  await as(AGENT);
  await db.query("select delete_property($1)", [ORIGINAL]);
  await as(SUPERADMIN);
  await db.query("select restore_property($1)", [COPY]);
  await as(COPY_AGENT);
  await db.query("select delete_property($1)", [COPY]);
  await as(SUPERADMIN);
  await db.query("select restore_property($1)", [ORIGINAL]);
  await asSystem();
  expect((await row(COPY))["deleted_at"]).not.toBeNull();
  expect(await row(WITHDRAWN_COPY)).toMatchObject({ deleted_at: null });
});

it("o copie retrasă din ansamblu rămâne retrasă după orice schimbare de stare", async () => {
  const withdrawn = "2026-12-01T10:00:00.000Z";
  await as(AGENT);
  for (const sql of [`status='reserved'`, `status='sold'`, `status='active'`, `publish_status='unpublished'`, `publish_status='published'`]) {
    await db.exec(`update properties set ${sql} where id='${ORIGINAL}'`);
  }
  await asSystem();
  await db.exec(`update properties set status='archived', archived_at=now(), archived_by='${AGENT}', pre_archive_status='active' where id='${ORIGINAL}'`);
  await db.exec(`update properties set status='active', archived_at=null, archived_by=null, pre_archive_status=null where id='${ORIGINAL}'`);
  await as(AGENT);
  await db.query("select delete_property($1)", [ORIGINAL]);
  await as(SUPERADMIN);
  await db.query("select restore_property($1)", [ORIGINAL]);
  await asSystem();
  const r = await row(WITHDRAWN_COPY);
  expect((r["development_withdrawn_at"] as Date).toISOString()).toBe(withdrawn);
  expect(r).toMatchObject({ status: "active", publish_status: "unpublished", deleted_at: null, development_id: id(30) });
});

it("schimbarea ajunge și la copia unei copii", async () => {
  await as(AGENT);
  await db.exec(`update properties set status='rented' where id='${ORIGINAL}'`);
  await asSystem();
  expect(await row(COPY_OF_COPY)).toMatchObject({ status: "rented", reference: "HB-300", development_id: id(31) });
  expect((await audits(COPY_OF_COPY))[0]).toMatchObject({ action: "property.state_synced_from_original", actor_id: AGENT, new_values: { original_reference: "HB-200", copy_reference: "HB-300" } });
});

it("o clonă obișnuită, un anunț fără legătură și originalul nu sunt atinse", async () => {
  const before = [await row(PLAIN_CLONE), await row(UNRELATED)];
  await as(AGENT);
  await db.exec(`update properties set status='sold', publish_status='unpublished' where id='${ORIGINAL}'`);
  await db.query("select delete_property($1)", [ORIGINAL]);
  await asSystem();
  expect([await row(PLAIN_CLONE), await row(UNRELATED)]).toEqual(before);
  // Schimbarea stării unei copii nu se întoarce la original.
  await db.exec(`set test.uid='${SUPERADMIN}'`);
  await db.query("select restore_property($1)", [ORIGINAL]);
  const original = pick(await row(ORIGINAL), STATE);
  await db.exec(`update properties set status='reserved', publish_status='published' where id='${COPY}'`);
  expect(pick(await row(ORIGINAL), STATE)).toEqual(original);
});

it("o copie cu altă stare rămâne așa până la următoarea schimbare de stare a originalului, iar conținutul nu pornește sincronizarea stării", async () => {
  await db.exec(`update properties set status='reserved', publish_status='unpublished' where id='${COPY}'`);
  await as(AGENT);
  await db.exec(`update properties set price=110000 where id='${ORIGINAL}'`);
  await asSystem();
  expect(await row(COPY)).toMatchObject({ status: "reserved", publish_status: "unpublished", price: "110000" });
  await as(AGENT);
  await db.exec(`update properties set status='negotiation' where id='${ORIGINAL}'`);
  await asSystem();
  // Doar ce s-a schimbat la original: statusul; publicarea copiei rămâne a ei.
  expect(await row(COPY)).toMatchObject({ status: "negotiation", publish_status: "unpublished" });
});

it("jurnalul de audit arată că starea copiei a venit din sincronizare, cu referința originalului și autorul", async () => {
  await as(AGENT);
  await db.exec(`update properties set status='sold', publish_status='unpublished' where id='${ORIGINAL}'`);
  await asSystem();
  expect(await audits(COPY)).toEqual([{ actor_id: AGENT, action: "property.state_synced_from_original",
    old_values: { status: "active", publish_status: "published" },
    new_values: { source: "original_sync", original_id: ORIGINAL, original_reference: "HB-100", copy_reference: "HB-200", fields: { status: "sold", publish_status: "unpublished" } } }]);
});

it("dacă schimbarea stării unei copii eșuează, originalul rămâne salvat, iar copia e actualizată la reîncercare", async () => {
  await db.exec("set test.fail_copy='on'");
  await as(AGENT);
  await db.exec(`update properties set status='sold' where id='${ORIGINAL}'`);
  await asSystem();
  expect(await row(ORIGINAL)).toMatchObject({ status: "sold" });
  expect(await row(COPY)).toMatchObject({ status: "active" });
  expect(await withdrawals()).toEqual([]);
  expect((await queue()).filter((q) => q["copy_id"] === COPY)).toEqual([{ copy_id: COPY, kind: "state", attempts: 1, last_error: "copie indisponibilă", state: { status: "sold" } }]);
  expect((await db.query("select jobname from cron.job")).rows).toEqual([{ jobname: "property-copy-sync" }]);

  // Între timp originalul devine și nepublicat: cererea rămasă se completează, nu se pierde.
  await as(AGENT);
  await db.exec(`update properties set publish_status='unpublished' where id='${ORIGINAL}'`);
  await asSystem();
  expect((await queue()).find((q) => q["copy_id"] === COPY)).toMatchObject({ state: { status: "sold", publish_status: "unpublished" } });

  await db.exec("set test.fail_copy='off'; update property_copy_sync_queue set next_attempt_at = now()");
  await db.query("select property_copy_sync_tick()");
  expect(await row(COPY)).toMatchObject({ status: "sold", publish_status: "unpublished", updated_by: AGENT });
  expect(await row(COPY_OF_COPY)).toMatchObject({ status: "sold", publish_status: "unpublished" });
  expect(await withdrawals()).toEqual([{ property_id: COPY, portal_key: "__all__", reason: "status_sold", status: "queued", requested_by: AGENT }]);
  expect(await queue()).toEqual([]);
  expect((await db.query("select * from cron.job")).rows).toEqual([]);
});

it("ștergerea păstrează drepturile de până acum, iar utilizatorii nu pot apela direct sincronizarea", async () => {
  await as(COPY_AGENT);
  await expect(db.query("select delete_property($1)", [ORIGINAL])).rejects.toThrow(/Nu ai dreptul/);
  await expect(db.query("select restore_property($1)", [ORIGINAL])).rejects.toThrow(/Doar administratorul platformei/);
  await expect(db.query("select property_soft_delete_apply($1, $2)", [ORIGINAL, COPY_AGENT])).rejects.toThrow(/permission denied/);
  await expect(db.query("select property_restore_apply($1, $2)", [ORIGINAL, COPY_AGENT])).rejects.toThrow(/permission denied/);
  await expect(db.query("select property_copy_state_apply($1)", [COPY])).rejects.toThrow(/permission denied/);
  await expect(db.exec(`update properties set deleted_at=now() where id='${COPY}'`)).rejects.toThrow(/acțiunile dedicate/);
  await asSystem();
  expect(await row(ORIGINAL)).toMatchObject({ deleted_at: null });
});
