/**
 * SY4: copiile din ansambluri preiau textele per portal ale originalului.
 * Rulează migrările reale (texte per portal, SY1, SY2, SY4) într-o bază de date locală (PGlite);
 * niciun portal și niciun email nu sunt atinse: cererile de actualizare rămân rânduri într-un tabel local.
 */
import { afterAll, beforeAll, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = id(1), AGENT = id(10), COPY_AGENT = id(11), SUPERADMIN = id(12);
const ORIGINAL = id(40), COPY = id(41), COPY_OF_COPY = id(42), DELETED_COPY = id(43), PLAIN_CLONE = id(44), UNRELATED = id(45);
const dir = "drizzle/migrations";
const file = (suffix: string) => readFileSync(`${dir}/${readdirSync(dir).find((f) => f.endsWith(suffix))}`, "utf8");
type Row = Record<string, unknown>;
type Text = { portal_key: string; title: string | null; description: string | null; enabled: boolean };
const texts = async (property: string) => (await db.query<Text>("select portal_key, title, description, enabled from property_portal_texts where property_id=$1 order by portal_key", [property])).rows;
const rawTexts = async (property: string) => (await db.query<Row>("select * from property_portal_texts where property_id=$1 order by portal_key", [property])).rows;
const as = (uid: string) => db.exec(`reset role; set test.uid='${uid}'; set role authenticated;`);
const asSystem = () => db.exec("reset role; set test.uid='';");
/** Aceleași scrieri ca salvarea manuală: fiecare text trimis e scris din nou, schimbat sau nu, de agentul autentificat. */
const save = async (property: string, list: Text[]) => {
  await db.exec(`set test.uid='${AGENT}'`);
  try {
    for (const t of list) await db.query(`insert into property_portal_texts (organization_id, property_id, portal_key, title, description, enabled, created_by, updated_by)
      values ($1,$2,$3,$4,$5,$6,auth.uid(),auth.uid())
      on conflict (property_id, portal_key) do update set title = excluded.title, description = excluded.description, enabled = excluded.enabled, updated_by = auth.uid(), updated_at = now()`,
      [ORG, property, t.portal_key, t.title, t.description, t.enabled]);
  } finally { await asSystem(); }
};
const jobs = async () => (await db.query<Row>("select property_id, portal_key, operation, requested_by, superadmin from portal_publish_jobs order by property_id, portal_key")).rows;
const queue = async () => (await db.query<Row>("select copy_id, kind, attempts, last_error from property_copy_sync_queue order by copy_id")).rows;
const audits = async (property: string) => (await db.query<{ actor_id: string; action: string; old_values: Row; new_values: Row }>("select actor_id, action, old_values, new_values from audit_logs where entity_id=$1 order by created_at", [property])).rows;
const selections = async () => (await db.query<Row>("select property_id, portal_key, enabled, promoted from portal_publications order by property_id, portal_key")).rows;
const clear = () => db.exec("delete from portal_publish_jobs; delete from audit_logs;");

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
  // Tabelul real al textelor per portal, cu regulile lui.
  await db.exec(file("_property_portal_texts.sql"));
  const activation = file("_portal_text_activation.sql");
  await db.exec(activation.slice(0, activation.indexOf("DO $migration$")));
  await db.exec(file("_sy1_development_copy_sync.sql"));
  await db.exec(file("_sy2_development_copy_state_sync.sql"));
  await db.exec(file("_sy4_development_copy_texts_sync.sql"));
  await db.exec(process.env["SY4_FIX_SQL"] ? readFileSync(process.env["SY4_FIX_SQL"], "utf8") : file("_sy4_copy_texts_listing_fix.sql"));
  await db.exec(`
-- Eșec provocat doar pentru textele copiilor, ca să verificăm că originalul rămâne salvat.
create function fail_copy_text() returns trigger language plpgsql as $$ declare r record; begin
  r := coalesce(new, old);
  if current_setting('test.fail_copy', true) = 'on' and exists (select 1 from properties p where p.id = r.property_id and p.cloned_from_property_id is not null) then
    raise exception 'copie indisponibilă'; end if;
  return r; end $$;
create trigger a_fail_copy_text before insert or update or delete on property_portal_texts for each row execute function fail_copy_text();
insert into properties(id, organization_id, reference, title, price, city, assigned_to, status, publish_status, development_id, market, cloned_from_property_id, deleted_at) values
 ('${ORIGINAL}', '${ORG}', 'HB-100', 'Apartament', 100000, 'Cluj-Napoca', '${AGENT}', 'active', 'published', null, null, null, null),
 ('${COPY}', '${ORG}', 'HB-200', 'Apartament', 100000, 'Florești', '${COPY_AGENT}', 'active', 'published', '${id(30)}', 'primary', '${ORIGINAL}', null),
 ('${COPY_OF_COPY}', '${ORG}', 'HB-300', 'Apartament', 100000, 'Apahida', '${COPY_AGENT}', 'active', 'published', '${id(31)}', 'primary', '${COPY}', null),
 ('${DELETED_COPY}', '${ORG}', 'HB-400', 'Apartament', 100000, 'Florești', '${COPY_AGENT}', 'active', 'published', '${id(30)}', 'primary', '${ORIGINAL}', now()),
 ('${PLAIN_CLONE}', '${ORG}', 'HB-500', 'Apartament', 100000, 'Cluj-Napoca', '${AGENT}', 'active', 'published', null, null, '${ORIGINAL}', null),
 ('${UNRELATED}', '${ORG}', 'HB-600', 'Casă', 250000, 'Cluj-Napoca', '${AGENT}', 'active', 'published', null, null, null, null);
-- Copia are două portaluri selectate, pe care e și publicată (o dată „published”, o dată „updated”). Pe „romimo” nu are selecție, iar anunțul e în eroare.
insert into portal_publications values
 ('${ORG}', '${ORIGINAL}', 'homezz', true, false), ('${ORG}', '${ORIGINAL}', 'olx', true, false), ('${ORG}', '${ORIGINAL}', 'romimo', true, false), ('${ORG}', '${ORIGINAL}', 'imobiliare_ro', true, false),
 ('${ORG}', '${COPY}', 'homezz', true, true), ('${ORG}', '${COPY}', 'olx', true, false);
insert into portal_listings values
 ('${ORG}', '${COPY}', 'homezz', 'published'), ('${ORG}', '${COPY}', 'olx', 'updated'), ('${ORG}', '${COPY}', 'imobiliare_ro', 'withdrawn'), ('${ORG}', '${COPY}', 'romimo', 'error'),
 ('${ORG}', '${DELETED_COPY}', 'homezz', 'published'), ('${ORG}', '${PLAIN_CLONE}', 'homezz', 'published'), ('${ORG}', '${UNRELATED}', 'homezz', 'published');
insert into property_portal_texts(organization_id, property_id, portal_key, title, description) values
 ('${ORG}', '${DELETED_COPY}', 'homezz', 'Text copie ștearsă', null), ('${ORG}', '${PLAIN_CLONE}', 'homezz', 'Text clonă', null), ('${ORG}', '${UNRELATED}', 'homezz', 'Text fără legătură', null);
delete from audit_logs;`);
});
afterAll(async () => db.close());

it("un text adăugat la original apare pe copie, și pentru un portal neselectat pe ea, fără să se creeze o selecție", async () => {
  const before = await selections();
  await save(ORIGINAL, [
    { portal_key: "homezz", title: "Titlu HomeZZ", description: "Descriere HomeZZ", enabled: true },
    { portal_key: "olx", title: "Titlu OLX", description: null, enabled: true },
    { portal_key: "romimo", title: "Titlu Romimo", description: "Descriere Romimo", enabled: false },
  ]);
  const expected = [
    { portal_key: "homezz", title: "Titlu HomeZZ", description: "Descriere HomeZZ", enabled: true },
    { portal_key: "olx", title: "Titlu OLX", description: null, enabled: true },
    { portal_key: "romimo", title: "Titlu Romimo", description: "Descriere Romimo", enabled: false },
  ];
  expect(await texts(ORIGINAL)).toEqual(expected);
  expect(await texts(COPY)).toEqual(expected);
  expect(await selections()).toEqual(before);
  expect(await queue()).toEqual([]);
  // Rândurile copiei sunt ale ei: alt id, anunțul și agenția copiei, autorul schimbării.
  const [own] = await rawTexts(COPY); const [source] = await rawTexts(ORIGINAL);
  expect(own).toMatchObject({ property_id: COPY, organization_id: ORG, created_by: AGENT, updated_by: AGENT });
  expect(own!["id"]).not.toBe(source!["id"]);
});

it("actualizarea se cere doar pentru perechile copie–portal deja publicate, ca update, fără publicări noi", async () => {
  expect(await jobs()).toEqual([
    { property_id: COPY, portal_key: "homezz", operation: "update", requested_by: AGENT, superadmin: false },
    { property_id: COPY, portal_key: "olx", operation: "update", requested_by: AGENT, superadmin: false },
  ]);
});

it("schimbarea ajunge și la copia unei copii", async () => {
  expect(await texts(COPY_OF_COPY)).toEqual(await texts(ORIGINAL));
  await save(ORIGINAL, [{ portal_key: "olx", title: "Titlu OLX nou", description: null, enabled: true }]);
  expect((await texts(COPY_OF_COPY)).find((t) => t.portal_key === "olx")).toMatchObject({ title: "Titlu OLX nou" });
});

it("modificarea titlului, a descrierii și a stării activ/inactiv ajunge pe copie, cu actualizare doar pe portalul cu text schimbat", async () => {
  await clear();
  // Salvarea manuală retrimite toate textele; doar cel de pe HomeZZ e schimbat.
  await save(ORIGINAL, [
    { portal_key: "homezz", title: "Titlu schimbat", description: "Descriere schimbată", enabled: false },
    { portal_key: "olx", title: "Titlu OLX nou", description: null, enabled: true },
    { portal_key: "romimo", title: "Titlu Romimo", description: "Descriere Romimo", enabled: false },
  ]);
  expect((await texts(COPY)).find((t) => t.portal_key === "homezz")).toEqual({ portal_key: "homezz", title: "Titlu schimbat", description: "Descriere schimbată", enabled: false });
  expect(await texts(COPY)).toEqual(await texts(ORIGINAL));
  expect(await jobs()).toEqual([{ property_id: COPY, portal_key: "homezz", operation: "update", requested_by: AGENT, superadmin: false }]);

  // Text schimbat pe un portal pe care copia nu e publicată: nicio cerere.
  await clear();
  await save(ORIGINAL, [{ portal_key: "romimo", title: "Titlu Romimo", description: "Altă descriere", enabled: true }]);
  expect((await texts(COPY)).find((t) => t.portal_key === "romimo")).toMatchObject({ description: "Altă descriere", enabled: true });
  expect(await jobs()).toEqual([]);

  // O salvare fără nicio schimbare nu atinge copia.
  const untouched = await rawTexts(COPY);
  await save(ORIGINAL, [{ portal_key: "romimo", title: "Titlu Romimo", description: "Altă descriere", enabled: true }]);
  expect(await rawTexts(COPY)).toEqual(untouched);
  expect(await audits(COPY)).toHaveLength(1);
});

it("jurnalul de audit arată că textele copiei au venit din sincronizare, cu referința originalului și autorul", async () => {
  const [entry] = await audits(COPY);
  expect(entry).toMatchObject({ actor_id: AGENT, action: "property_portal_texts.synced_from_original",
    old_values: { romimo: { title: "Titlu Romimo", description: "Descriere Romimo", enabled: false } },
    new_values: { source: "original_sync", original_id: ORIGINAL, original_reference: "HB-100", copy_reference: "HB-200", portals: ["romimo"],
      texts: { romimo: { title: "Titlu Romimo", description: "Altă descriere", enabled: true } } } });
  expect((await audits(COPY_OF_COPY))[0]).toMatchObject({ actor_id: AGENT, new_values: { original_id: COPY, original_reference: "HB-200", copy_reference: "HB-300" } });
});

it("un text șters din original dispare de pe copie", async () => {
  await clear();
  await db.exec(`set test.uid='${AGENT}'; delete from property_portal_texts where property_id='${ORIGINAL}' and portal_key='olx'; set test.uid='';`);
  expect((await texts(ORIGINAL)).map((t) => t.portal_key)).toEqual(["homezz", "romimo"]);
  expect((await texts(COPY)).map((t) => t.portal_key)).toEqual(["homezz", "romimo"]);
  expect((await texts(COPY_OF_COPY)).map((t) => t.portal_key)).toEqual(["homezz", "romimo"]);
  expect(await jobs()).toEqual([{ property_id: COPY, portal_key: "olx", operation: "update", requested_by: AGENT, superadmin: false }]);
  expect((await audits(COPY))[0]).toMatchObject({ old_values: { olx: { title: "Titlu OLX nou" } }, new_values: { portals: ["olx"], texts: {} } });
});

it("un text adăugat manual doar pe copie dispare la următoarea schimbare a textelor originalului, iar originalul nu se schimbă din cauza copiei", async () => {
  const original = await rawTexts(ORIGINAL);
  await db.exec(`insert into property_portal_texts(organization_id, property_id, portal_key, title, description) values ('${ORG}', '${COPY}', 'imobiliare_ro', 'Scris pe copie', 'Doar aici');
    update property_portal_texts set title='Titlu schimbat pe copie' where property_id='${COPY}' and portal_key='homezz';
    delete from property_portal_texts where property_id='${COPY}' and portal_key='romimo';`);
  expect(await rawTexts(ORIGINAL)).toEqual(original);
  expect((await texts(COPY)).map((t) => [t.portal_key, t.title])).toEqual([["homezz", "Titlu schimbat pe copie"], ["imobiliare_ro", "Scris pe copie"]]);
  // Editarea copiei se duce mai departe doar la copiile ei.
  expect(await texts(COPY_OF_COPY)).toEqual(await texts(COPY));

  // Schimbările de conținut și de stare ale originalului nu aliniază textele.
  await db.exec(`update properties set price=120000, title='Apartament renovat' where id='${ORIGINAL}'; update properties set status='reserved' where id='${ORIGINAL}';`);
  expect((await texts(COPY)).map((t) => t.portal_key)).toEqual(["homezz", "imobiliare_ro"]);

  await save(ORIGINAL, [{ portal_key: "romimo", title: "Titlu Romimo", description: "Descriere finală", enabled: true }]);
  for (const property of [COPY, COPY_OF_COPY]) expect(await texts(property)).toEqual(await texts(ORIGINAL));
  expect((await texts(COPY)).map((t) => t.portal_key)).toEqual(["homezz", "romimo"]);
});

it("o copie ștearsă, o clonă obișnuită și un anunț fără legătură nu sunt atinse", async () => {
  expect((await texts(DELETED_COPY)).map((t) => t.title)).toEqual(["Text copie ștearsă"]);
  expect((await texts(PLAIN_CLONE)).map((t) => t.title)).toEqual(["Text clonă"]);
  expect((await texts(UNRELATED)).map((t) => t.title)).toEqual(["Text fără legătură"]);
  const touched = (await db.query<{ p: string }>("select distinct property_id p from portal_publish_jobs union select distinct entity_id from audit_logs where action like '%synced%'")).rows.map((r) => r.p);
  for (const property of [DELETED_COPY, PLAIN_CLONE, UNRELATED]) expect(touched).not.toContain(property);
  expect((await db.query("select * from portal_publications where property_id = any($1)", [[DELETED_COPY, PLAIN_CLONE, UNRELATED, COPY_OF_COPY]])).rows).toEqual([]);
});

it("dacă alinierea unei copii eșuează, textele originalului rămân salvate, iar copia e aliniată la reîncercare", async () => {
  await clear();
  const stale = await texts(COPY);
  await db.exec("set test.fail_copy='on'");
  await save(ORIGINAL, [{ portal_key: "homezz", title: "Titlu după eșec", description: "Descriere după eșec", enabled: true }]);
  expect((await texts(ORIGINAL)).find((t) => t.portal_key === "homezz")).toMatchObject({ title: "Titlu după eșec", enabled: true });
  expect(await texts(COPY)).toEqual(stale);
  expect(await jobs()).toEqual([]);
  expect(await queue()).toEqual([{ copy_id: COPY, kind: "texts", attempts: 1, last_error: "copie indisponibilă" }]);
  expect((await db.query("select jobname, schedule from cron.job")).rows).toEqual([{ jobname: "property-copy-sync", schedule: "* * * * *" }]);

  await db.exec("update property_copy_sync_queue set next_attempt_at = now()");
  expect((await db.query<{ n: number }>("select property_copy_sync_tick() n")).rows[0]!.n).toBe(0);
  expect(await queue()).toEqual([{ copy_id: COPY, kind: "texts", attempts: 2, last_error: "copie indisponibilă" }]);

  await db.exec("set test.fail_copy='off'; update property_copy_sync_queue set next_attempt_at = now()");
  expect((await db.query<{ n: number }>("select property_copy_sync_tick() n")).rows[0]!.n).toBe(1);
  for (const property of [COPY, COPY_OF_COPY]) expect(await texts(property)).toEqual(await texts(ORIGINAL));
  expect(await queue()).toEqual([]);
  expect((await db.query("select * from cron.job")).rows).toEqual([]);
  // Autorul schimbării și cererea către portal se păstrează și la reîncercare.
  expect((await audits(COPY))[0]).toMatchObject({ actor_id: AGENT, action: "property_portal_texts.synced_from_original" });
  expect(await jobs()).toEqual([{ property_id: COPY, portal_key: "homezz", operation: "update", requested_by: AGENT, superadmin: false }]);
});

it("textele originalului nu se schimbă niciodată din cauza copiilor, iar sincronizarea nu poate fi pornită direct", async () => {
  const actions = (await db.query<{ action: string }>("select distinct action from audit_logs where entity_id=$1", [ORIGINAL])).rows.map((r) => r.action);
  expect(actions).toEqual([]);
  expect((await db.query<{ n: number }>("select count(*)::int n from property_portal_texts t where t.property_id=$1 and t.updated_by is distinct from $2", [ORIGINAL, AGENT])).rows[0]!.n).toBe(0);
  await as(AGENT);
  await expect(db.query("select property_copy_texts_apply($1)", [COPY])).rejects.toThrow(/permission denied/);
  await expect(db.query("select property_copy_sync_tick()")).rejects.toThrow(/permission denied/);
  await asSystem();
});

it("o coloană nouă a textelor per portal intră singură în sincronizare", async () => {
  await db.exec(`alter table property_portal_texts add column subtitle text; update property_portal_texts set subtitle='Subtitlu' where property_id='${ORIGINAL}' and portal_key='homezz';`);
  expect((await rawTexts(COPY)).find((t) => t["portal_key"] === "homezz")).toMatchObject({ subtitle: "Subtitlu" });
  expect((await rawTexts(COPY_OF_COPY)).find((t) => t["portal_key"] === "homezz")).toMatchObject({ subtitle: "Subtitlu" });
});
