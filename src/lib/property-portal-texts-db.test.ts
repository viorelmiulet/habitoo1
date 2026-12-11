/**
 * PT1: salvarea manuală a textelor per portal, pe structura reală.
 * Rulează într-o bază de date locală (PGlite) migrările reale ale textelor, ale cozii de actualizări
 * (`enqueue_portal_contact_update`, `start_portal_contact_updates`) și ale sincronizării copiilor (SY1, SY2, SY4).
 * `portal_listings` are coloanele reale (`portal`, `status`). Niciun portal și niciun email nu sunt atinse:
 * cererile de actualizare rămân rânduri într-un tabel local.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = id(1), OTHER_ORG = id(2), AGENT = id(10), OTHER_AGENT = id(11), ADMIN = id(12), FOREIGN_ADMIN = id(13);
const OWN = id(20), OTHER = id(21), ORIGINAL = id(40), COPY = id(41);
const dir = "drizzle/migrations";
const file = (suffix: string) => readFileSync(`${dir}/${readdirSync(dir).find((f) => f.endsWith(suffix))}`, "utf8");
/** Definiția reală a unei funcții, tăiată din migrarea ei. */
const fn = (suffix: string, name: string) => {
  const sql = file(suffix); const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (start < 0) throw new Error(`Funcția ${name} lipsește din ${suffix}`);
  return sql.slice(start, sql.indexOf("$$;", start) + 3);
};
type Row = Record<string, unknown>;
type Text = { portal_key: string; title?: string | null; description?: string | null; enabled?: boolean };
const asSystem = () => db.exec("reset role; set test.uid='';");
const as = (uid: string | null) => db.exec(`reset role; set test.uid='${uid ?? ""}'; set role ${uid ? "authenticated" : "anon"};`);
/** Salvarea reală, ca utilizator autentificat. Întoarce rezultatul sau eroarea. */
async function save(uid: string | null, property: string, list: Text[]): Promise<{ queued?: string[]; error?: string }> {
  await as(uid);
  try {
    const result = await db.query<{ queued: string[] }>("select save_property_portal_texts($1,$2::jsonb) as queued", [property, JSON.stringify(list)]);
    return { queued: result.rows[0]!.queued };
  } catch (caught) { return { error: (caught as Error).message }; } finally { await asSystem(); }
}
const texts = async (property: string) => (await db.query<Row>("select portal_key, title, description, enabled from property_portal_texts where property_id=$1 order by portal_key", [property])).rows;
const jobs = async () => (await db.query<Row>("select property_id, portal_key, operation, enabled, requested_by, superadmin, status from portal_publish_jobs order by property_id, portal_key")).rows;
const audits = async (property: string) => (await db.query<Row>("select actor_id, action, old_values, new_values from audit_logs where entity_id=$1 order by created_at", [property])).rows;
const selections = async () => (await db.query<Row>("select property_id, portal_key, enabled, promoted from portal_publications order by property_id, portal_key")).rows;
const listings = async () => (await db.query<Row>("select property_id, portal, status from portal_listings order by property_id, portal")).rows;
const clear = () => db.exec("delete from portal_publish_jobs; delete from audit_logs; delete from publish_arms;");
const job = (property: string, portal: string, by = AGENT) => ({ property_id: property, portal_key: portal, operation: "update", enabled: true, requested_by: by, superadmin: false, status: "queued" });

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
create role authenticated; create role anon; create role service_role; create schema auth; create schema cron;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create table organizations(id uuid primary key); insert into organizations values ('${ORG}'), ('${OTHER_ORG}');
create table profiles(id uuid primary key, organization_id uuid);
create table user_roles(user_id uuid, role text, organization_id uuid);
create function current_org() returns uuid language sql stable security definer as $$ select organization_id from profiles where id = auth.uid() $$;
create function is_superadmin() returns boolean language sql stable security definer as $$ select exists(select 1 from user_roles where user_id = auth.uid() and role = 'superadmin') $$;
create function is_org_admin() returns boolean language sql stable security definer as $$ select exists(select 1 from user_roles where user_id = auth.uid() and role = 'agency_admin') $$;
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
alter table properties enable row level security;
create policy properties_sel on properties for select to authenticated using (organization_id = current_org() and (is_org_admin() or assigned_to = auth.uid()));
grant usage on schema auth to authenticated, anon; grant select on properties to authenticated;
create table portal_publications(organization_id uuid, property_id uuid, portal_key text, enabled boolean, promoted boolean);
-- Coloanele reale ale evidenței anunțurilor de pe portaluri: „portal” (nu „portal_key”) și starea published/updated/withdrawn/error/pending.
create table portal_listings(id uuid primary key default gen_random_uuid(), organization_id uuid not null, portal text not null, property_id uuid not null,
  external_id text, status text not null default 'pending', published_at timestamptz, last_sync_at timestamptz, last_error text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (property_id, portal));
create table portal_status_withdraw_items(id uuid primary key default gen_random_uuid(), organization_id uuid, property_id uuid, portal_key text not null, reason text not null, status text not null default 'queued', requested_by uuid, created_at timestamptz default now());
create function portal_status_withdraw_arm() returns void language sql as $$ select $$;
create table portal_publish_jobs(id uuid primary key default gen_random_uuid(), organization_id uuid not null, property_id uuid not null, portal_key text not null, enabled boolean not null,
  sync_existing boolean not null default true, requested_by uuid not null, superadmin boolean not null default false, status text not null default 'queued',
  operation text not null default 'apply', next_attempt_at timestamptz not null default now(), contact_update_requested_by uuid);
create unique index portal_publish_jobs_one_active on portal_publish_jobs(property_id, portal_key) where status in ('queued','running');
create table publish_arms(at timestamptz default now());
create function close_stale_portal_publish_jobs(uuid) returns integer language sql as $$ select 0 $$;
-- Pornirea lucrătorului de publicare e singura parte înlocuită: aici doar se notează, fără nicio trimitere.
create function portal_publish_arm() returns void language sql security definer as $$ insert into publish_arms default values $$;`);
  // Coada reală de actualizări, din migrările ei.
  await db.exec(fn("_property_contact_updates.sql", "enqueue_portal_contact_update"));
  await db.exec(fn("_atomic_queue_starts.sql", "start_portal_contact_updates"));
  await db.exec("revoke all on function start_portal_contact_updates(uuid,uuid,boolean,jsonb), enqueue_portal_contact_update(uuid,uuid,text,uuid,boolean,timestamptz) from public, anon, authenticated;");
  // Tabelul real al textelor per portal, apoi sincronizarea copiilor și salvarea reparată.
  await db.exec(file("_property_portal_texts.sql"));
  const activation = file("_portal_text_activation.sql");
  await db.exec(activation.slice(0, activation.indexOf("DO $migration$")));
  await db.exec(file("_sy1_development_copy_sync.sql"));
  await db.exec(file("_sy2_development_copy_state_sync.sql"));
  await db.exec(file("_sy4_development_copy_texts_sync.sql"));
  await db.exec(file("_sy4_copy_texts_listing_fix.sql"));
  await db.exec(process.env["PT1_SQL"] ? readFileSync(process.env["PT1_SQL"], "utf8") : file("_pt1_portal_texts_save_fix.sql"));
  await db.exec(`
insert into profiles values ('${AGENT}','${ORG}'), ('${OTHER_AGENT}','${ORG}'), ('${ADMIN}','${ORG}'), ('${FOREIGN_ADMIN}','${OTHER_ORG}');
insert into user_roles values ('${AGENT}','agent','${ORG}'), ('${OTHER_AGENT}','agent','${ORG}'), ('${ADMIN}','agency_admin','${ORG}'), ('${FOREIGN_ADMIN}','agency_admin','${OTHER_ORG}');
insert into properties(id, organization_id, reference, title, price, city, assigned_to, status, publish_status, development_id, market, cloned_from_property_id) values
 ('${OWN}', '${ORG}', 'HB-20', 'Apartament', 100000, 'Cluj-Napoca', '${AGENT}', 'active', 'published', null, null, null),
 ('${OTHER}', '${ORG}', 'HB-21', 'Casă', 200000, 'Cluj-Napoca', '${OTHER_AGENT}', 'active', 'published', null, null, null),
 ('${ORIGINAL}', '${ORG}', 'HB-100', 'Apartament', 100000, 'Cluj-Napoca', '${AGENT}', 'active', 'published', null, null, null),
 ('${COPY}', '${ORG}', 'HB-200', 'Apartament', 100000, 'Florești', '${OTHER_AGENT}', 'active', 'published', '${id(30)}', 'primary', '${ORIGINAL}');
-- Anunțul propriu are șase portaluri selectate; „kyero” nu e selectat. Stările anunțurilor de portal acoperă toate cazurile.
insert into portal_publications values
 ('${ORG}','${OWN}','homezz',true,false), ('${ORG}','${OWN}','olx',true,false), ('${ORG}','${OWN}','romimo',true,false),
 ('${ORG}','${OWN}','vdi',true,false), ('${ORG}','${OWN}','storia',true,false), ('${ORG}','${OWN}','imospot',true,false), ('${ORG}','${OWN}','kyero',false,false),
 ('${ORG}','${OTHER}','homezz',true,false),
 ('${ORG}','${ORIGINAL}','homezz',true,false), ('${ORG}','${ORIGINAL}','olx',true,false),
 ('${ORG}','${COPY}','homezz',true,true);
insert into portal_listings(organization_id, property_id, portal, status) values
 ('${ORG}','${OWN}','homezz','published'), ('${ORG}','${OWN}','olx','updated'), ('${ORG}','${OWN}','romimo','withdrawn'),
 ('${ORG}','${OWN}','vdi','error'), ('${ORG}','${OWN}','storia','pending'),
 ('${ORG}','${OTHER}','homezz','published'),
 ('${ORG}','${ORIGINAL}','homezz','published'), ('${ORG}','${COPY}','homezz','updated');
delete from audit_logs;`);
});
afterAll(async () => db.close());

describe("salvarea manuală a textelor per portal", () => {
  it("un text pe un portal selectat se salvează cu titlu, descriere și stare, lasă intrarea de audit și nu cere nimic pentru un anunț nepublicat", async () => {
    const before = { selections: await selections(), listings: await listings() };
    const result = await save(AGENT, OWN, [{ portal_key: "imospot", title: "  Titlu Imospot  ", description: "Descriere Imospot", enabled: true }]);
    expect(result).toEqual({ queued: [] });
    expect(await texts(OWN)).toEqual([{ portal_key: "imospot", title: "Titlu Imospot", description: "Descriere Imospot", enabled: true }]);
    expect(await audits(OWN)).toEqual([{ actor_id: AGENT, action: "property_portal_texts.saved", old_values: [],
      new_values: [{ portal_key: "imospot", title: "Titlu Imospot", description: "Descriere Imospot", enabled: true }] }]);
    expect(await jobs()).toEqual([]);
    // Salvarea nu creează selecții și nu publică nimic nou.
    expect({ selections: await selections(), listings: await listings() }).toEqual(before);
  });

  it("pentru un anunț deja publicat pe portal (published) se cere actualizarea, ca update", async () => {
    await clear();
    expect(await save(AGENT, OWN, [{ portal_key: "homezz", title: "Titlu HomeZZ", description: "" }])).toEqual({ queued: ["homezz"] });
    expect((await texts(OWN)).find((t) => t["portal_key"] === "homezz")).toEqual({ portal_key: "homezz", title: "Titlu HomeZZ", description: null, enabled: true });
    expect(await jobs()).toEqual([job(OWN, "homezz")]);
    expect((await db.query("select count(*)::int n from publish_arms")).rows[0]).toEqual({ n: 1 });
  });

  it("cu mai multe texte, rezultatul cuprinde doar portalurile published sau updated; retras, în eroare, în așteptare și nepublicat nu primesc cerere", async () => {
    await clear();
    const before = { selections: await selections(), listings: await listings() };
    const result = await save(AGENT, OWN, [
      { portal_key: "romimo", title: "Titlu Romimo" }, { portal_key: "olx", title: "Titlu OLX", description: "Descriere OLX" },
      { portal_key: "vdi", title: "Titlu VDI" }, { portal_key: "storia", title: "Titlu Storia" },
      { portal_key: "imospot", title: "Titlu Imospot nou" }, { portal_key: "homezz", title: "Titlu HomeZZ nou" },
    ]);
    expect(result).toEqual({ queued: ["olx", "homezz"] });
    expect(await jobs()).toEqual([job(OWN, "homezz"), job(OWN, "olx")]);
    expect((await texts(OWN)).map((t) => t["portal_key"])).toEqual(["homezz", "imospot", "olx", "romimo", "storia", "vdi"]);
    expect({ selections: await selections(), listings: await listings() }).toEqual(before);
    expect(await audits(OWN)).toHaveLength(1);
  });

  it("debifarea păstrează textul salvat și cere aceeași actualizare; o cerere deja aflată în coadă nu se dublează", async () => {
    const result = await save(AGENT, OWN, [{ portal_key: "homezz", title: "Titlu păstrat", description: "Descriere păstrată", enabled: false }]);
    expect(result).toEqual({ queued: ["homezz"] });
    expect((await texts(OWN)).find((t) => t["portal_key"] === "homezz")).toEqual({ portal_key: "homezz", title: "Titlu păstrat", description: "Descriere păstrată", enabled: false });
    expect(await jobs()).toEqual([job(OWN, "homezz"), job(OWN, "olx")]);
  });

  it("salvarea pe un portal neselectat e refuzată și nu lasă nimic în urmă", async () => {
    await clear();
    const before = await texts(OWN);
    // Un text valid alături de unul pe portal neselectat: se anulează toată salvarea.
    const result = await save(AGENT, OWN, [{ portal_key: "homezz", title: "Nu trebuie să rămână" }, { portal_key: "kyero", title: "Interzis" }]);
    expect(result.error).toContain("Portalul nu este selectat pentru acest anunț.");
    expect((await save(AGENT, OWN, [{ portal_key: "inexistent", title: "Interzis" }])).error).toContain("Portalul nu este selectat");
    expect(await texts(OWN)).toEqual(before);
    expect(await jobs()).toEqual([]);
    expect(await audits(OWN)).toEqual([]);
  });

  it("limitele de lungime rămân: titlu peste 500 sau descriere peste 20000 de caractere sunt refuzate", async () => {
    expect((await save(AGENT, OWN, [{ portal_key: "homezz", title: "a".repeat(501) }])).error).toContain("Text prea lung.");
    expect((await save(AGENT, OWN, [{ portal_key: "homezz", description: "a".repeat(20001) }])).error).toContain("Text prea lung.");
    expect((await save(AGENT, OWN, [{ portal_key: "homezz", title: "a".repeat(500) }])).queued).toEqual(["homezz"]);
  });

  it("un utilizator fără drept de editare e refuzat: alt agent, administratorul altei agenții și un vizitator neautentificat", async () => {
    await clear();
    const before = await texts(OTHER);
    const text = [{ portal_key: "homezz", title: "Interzis" }];
    expect((await save(AGENT, OTHER, text)).error).toContain("Nu ai dreptul să editezi textele acestui anunț.");
    expect((await save(FOREIGN_ADMIN, OTHER, text)).error).toContain("Nu ai dreptul să editezi textele acestui anunț.");
    expect((await save(null, OTHER, text)).error).toBeTruthy();
    // Scrierea directă în tabel rămâne și ea refuzată.
    await as(AGENT);
    let direct: unknown = null;
    try { await db.query("insert into property_portal_texts(organization_id,property_id,portal_key,title) values($1,$2,'homezz','Interzis')", [ORG, OTHER]); } catch (caught) { direct = caught; }
    await asSystem();
    expect(direct).toBeTruthy();
    expect(await texts(OTHER)).toEqual(before);
    expect(await jobs()).toEqual([]);
    expect(await audits(OTHER)).toEqual([]);
  });

  it("administratorul agenției poate salva textul unui anunț al altui agent", async () => {
    expect(await save(ADMIN, OTHER, [{ portal_key: "homezz", title: "Titlu de la administrator" }])).toEqual({ queued: ["homezz"] });
    expect(await jobs()).toEqual([job(OTHER, "homezz", ADMIN)]);
    expect((await audits(OTHER))[0]).toMatchObject({ actor_id: ADMIN, action: "property_portal_texts.saved" });
  });

  it("un text salvat pe un original cu copie în ansamblu ajunge pe copie, cu salvarea reală", async () => {
    await clear();
    const before = await selections();
    const result = await save(AGENT, ORIGINAL, [
      { portal_key: "homezz", title: "Titlu original HomeZZ", description: "Descriere originală", enabled: true },
      { portal_key: "olx", title: "Titlu original OLX", enabled: false },
    ]);
    expect(result).toEqual({ queued: ["homezz"] });
    const expected = [
      { portal_key: "homezz", title: "Titlu original HomeZZ", description: "Descriere originală", enabled: true },
      { portal_key: "olx", title: "Titlu original OLX", description: null, enabled: false },
    ];
    expect(await texts(ORIGINAL)).toEqual(expected);
    // Copia primește ambele texte, și pe cel al portalului pe care nu îl are selectat, fără selecții noi.
    expect(await texts(COPY)).toEqual(expected);
    expect(await selections()).toEqual(before);
    // Actualizare pentru original și pentru copie doar pe portalul unde fiecare e deja publicat.
    expect(await jobs()).toEqual([job(ORIGINAL, "homezz"), job(COPY, "homezz")]);
    expect((await audits(ORIGINAL)).map((a) => a["action"])).toEqual(["property_portal_texts.saved"]);
    expect((await audits(COPY))[0]).toMatchObject({ actor_id: AGENT, action: "property_portal_texts.synced_from_original", new_values: { original_reference: "HB-100" } });
    expect((await db.query("select count(*)::int n from property_copy_sync_queue")).rows[0]).toEqual({ n: 0 });
  });
});
