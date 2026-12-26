/**
 * AL1 — alocarea nu mai pune la coadă anunțuri deja alocate sau deja în așteptare, iar curățarea
 * unică închide comenzile fără nimic de făcut. Pe funcțiile reale din migrări (PGlite).
 */
import { beforeAll, afterAll, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const DIR = "drizzle/migrations/";
const AL1 = DIR + "0426_al1_clone_job_dedupe.sql";
const ALL_TAKEN = "Toate anunțurile selectate sunt deja în ansamblu sau în curs de alocare.";
let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const as = async (uid: number, org: number) => db.exec(`reset role;set test.uid='${id(uid)}';set test.org='${id(org)}';set role authenticated;`);
const svc = async () => db.exec(`reset role;set test.uid='';set test.org='';`);
const one = async <T,>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows[0]!;
const count = async (sql: string, args: unknown[] = []) => (await db.query(sql, args)).rows.length;
const start = async (dev: number, props: number[], uid = 10) => {
  await as(uid, 1);
  try { return (await one<{ r: string }>("select start_development_clone_job($1,$2) r", [id(dev), props.map(id)])).r; } finally { await svc(); }
};
const job = (j: string) => one<{ status: string; total: number; processed: number; property_ids: string[]; result: unknown; finished_at: string | null; locked_until: string | null }>(
  "select status,total,processed,property_ids,result,finished_at,locked_until from development_clone_jobs where id=$1", [j]);
/** O copie neștearsă a originalului în ansamblu, ca după o alocare terminată. */
const copy = async (dev: number, original: number) => {
  await as(10, 1);
  await db.query(
    "insert into properties(organization_id,reference,title,assigned_to,status,market,development_id,cloned_from_property_id) values($1,$2,'copie',$3,'active','primary',$4,$5)",
    [id(1), `C-${dev}-${original}`, id(10), id(dev), id(original)]);
  await svc();
};
/** O comandă veche, pusă direct în coadă, cu vechimea dată în minute. */
const queued = async (n: number, dev: number, props: number[], minutesAgo: number, extra: Record<string, unknown> = {}) => {
  const row = { status: "queued", processed: 0, locked: null as string | null, current: null as string | null, operation: "clone", ...extra };
  await db.query(
    `insert into development_clone_jobs(id,organization_id,development_id,requested_by,property_ids,total,status,processed,locked_until,current_item,operation,created_at,result)
     values($1,$2,$3,$4,$5,$6,$7,$8,${row.locked ? `now()+interval '${row.locked}'` : "null"},$9,$10,now()-make_interval(mins => $11),$12)`,
    [id(n), id(1), id(dev), id(10), props.map(id), props.length, row.status, row.processed, row.current, row.operation, minutesAgo, JSON.stringify({ copies: [{ kept: n }], skipped: [], photoErrors: 0, portalSkipped: [] })]);
  return id(n);
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role authenticated;create role anon;create role service_role;create schema auth;create schema cron;
create function auth.uid() returns uuid language sql stable as $$select coalesce(nullif(current_setting('test.uid',true),''),nullif(current_setting('request.jwt.claim.sub',true),''))::uuid$$;
create function current_org() returns uuid language plpgsql stable security definer as $$begin return coalesce(nullif(current_setting('test.org',true),'')::uuid,(select organization_id from profiles where id=auth.uid()));end$$;create function is_org_admin() returns boolean language sql stable as $$select false$$;create table private_listing_imports(property_id uuid,organization_id uuid,imported_by uuid);create table notifications(id uuid primary key default gen_random_uuid(),organization_id uuid,user_id uuid,type text,title text,body text,link text);create schema net;create table kicks(n int);create function net.http_post(url text,headers jsonb,body jsonb) returns bigint language sql as $$insert into kicks values(1) returning 1::bigint$$;create function cron_nonce_issue(text) returns text language sql as $$select 'n'$$;grant insert on kicks to authenticated;grant usage on schema net to authenticated;
create function is_superadmin() returns boolean language sql stable as $$select false$$;create type app_role as enum('superadmin','agency_admin','agent');create function has_role(uuid,app_role) returns boolean language sql stable as $$select false$$;
create sequence property_reference_seq start 5000;create function next_property_reference() returns text language sql security definer as $$select 'HB-'||nextval('property_reference_seq')$$;
create table organizations(id uuid primary key);create table profiles(id uuid primary key,organization_id uuid,is_active boolean);
create table properties(id uuid primary key default gen_random_uuid(),organization_id uuid,reference text,external_id text,source text,title text,assigned_to uuid,deleted_at timestamptz,deleted_by uuid,pre_delete_status text,status text,for_sale boolean,sale_price numeric,sale_currency text,currency text,for_rent boolean,rent_price numeric,rent_currency text,rooms int,features text[],created_at timestamptz default now(),updated_at timestamptz default now(),created_by uuid,updated_by uuid,publish_status text default 'unpublished',published_at timestamptz,archived_at timestamptz,archived_by uuid,pre_archive_status text);
create table property_images(id uuid primary key default gen_random_uuid(),organization_id uuid,property_id uuid,url text,position int,is_primary boolean,is_confidential boolean,include_in_publish boolean,alt text,width int,height int,storage_path text,source_url text,created_at timestamptz default now(),created_by uuid,updated_by uuid);
create table portal_connections(id uuid primary key,organization_id uuid,portal text,status text,portal_credentials_encrypted text);create table portal_publications(property_id uuid,portal_key text,enabled boolean);create table portal_listings(property_id uuid,portal text,external_id text);create table portal_publish_jobs(status text,contact_update_requested_by uuid);
create function portal_publish_arm() returns void language sql as $$select$$;create function portal_publish_kick() returns void language sql as $$select$$;
grant usage on schema auth to authenticated;grant select,insert,update on properties,property_images to authenticated;grant select on organizations,profiles,portal_publications,portal_listings to authenticated;
alter table properties enable row level security;create policy p_sel on properties for select to authenticated using (organization_id=current_org() and assigned_to=auth.uid());create policy p_ins on properties for insert to authenticated with check (organization_id=current_org());create policy p_upd on properties for update to authenticated using (organization_id=current_org());
alter table property_images enable row level security;create policy i_all on property_images for all to authenticated using (organization_id=current_org()) with check (organization_id=current_org());`);
  for (const f of ["0292_ans1_developments.sql", "0293_ans1_gallery_and_guards.sql", "0294_ans1_batch_summaries.sql", "0295_ans2_storia_primary_market.sql", "0296_ans2_storia_selection_guards.sql", "0297_ans2_storia_cleanup_tracking.sql", "0300_ans4_storia_clone_not_move.sql", "0301_ans4_storia_clone_public_url.sql", "0302_ans5_clone_properties_to_development.sql", "0303_ans6_clone_keeps_publish_status.sql", "0304_ans7_development_clone_jobs.sql", "0305_ans7_clone_kick_grant.sql"]) await db.exec(readFileSync(DIR + f, "utf8"));
  await db.exec(`ALTER TABLE public.development_clone_jobs ADD COLUMN operation text NOT NULL DEFAULT 'clone' CHECK(operation IN ('clone','withdraw','republish','remove'));`);
  await db.exec(readFileSync(DIR + "0398_cl1_clone_job_retry.sql", "utf8"));
  // 10 = agentul ansamblurilor; 11 = coleg fără drept de editare; proprietățile 101–130 sunt ale lui 10.
  await db.exec(`insert into organizations values('${id(1)}');insert into profiles values('${id(10)}','${id(1)}',true),('${id(11)}','${id(1)}',true);
insert into developments(id,organization_id,name,assigned_to,status) values('${id(30)}','${id(1)}','Parcul Verde','${id(10)}','active'),('${id(31)}','${id(1)}','Lacul Albastru','${id(10)}','active');
insert into properties(id,organization_id,reference,title,assigned_to,status,market,publish_status) select ('00000000-0000-4000-8000-'||lpad((100+g)::text,12,'0'))::uuid,'${id(1)}','HB-'||(100+g),'A'||g,'${id(10)}','active','secondary','published' from generate_series(1,30) g;`);
  await copy(30, 101); await copy(30, 102); await copy(30, 113);
});
afterAll(async () => db.close());

it("curățarea închide dublurile, păstrează prima comandă utilă și nu atinge comenzile blocate", async () => {
  const allCopied = await queued(201, 30, [101, 102], 90);
  const useful = await queued(202, 30, [103, 104], 80);
  const duplicate = await queued(203, 30, [103, 104, 101], 70);
  const partlyNew = await queued(204, 30, [104, 105], 60);
  const locked = await queued(205, 30, [101], 50, { status: "running", locked: "5 minutes" });
  const inProgress = await queued(206, 30, [102], 40, { status: "running", current: JSON.stringify({ index: 0, copies: [], files: [], skipped: [] }) });
  const otherDevelopment = await queued(207, 31, [101], 30);
  const resumed = await queued(208, 30, [106, 101], 20, { status: "running", processed: 1 });
  await db.exec("set habitoo.development_enqueue='on'");
  const withdraw = await queued(209, 30, [101], 10, { operation: "withdraw" });
  const emptyTail = await queued(210, 30, [101], 5, { status: "running", processed: 1 });
  const before = { properties: await count("select 1 from properties"), jobs: await count("select 1 from development_clone_jobs"), kicks: await count("select 1 from kicks") };

  await db.exec(readFileSync(AL1, "utf8"));

  const status = async (j: string) => (await job(j)).status;
  expect(await Promise.all([allCopied, duplicate, resumed].map(status))).toEqual(["done", "done", "done"]);
  expect(await Promise.all([useful, partlyNew, otherDevelopment, withdraw].map(status))).toEqual(["queued", "queued", "queued", "queued"]);
  expect(await Promise.all([locked, inProgress, emptyTail].map(status))).toEqual(["running", "running", "running"]);
  expect((await job(locked)).locked_until).not.toBeNull();
  // processed și result rămân; comanda închisă are dată de final și nicio blocare.
  expect(await job(resumed)).toMatchObject({ processed: 1, total: 2, locked_until: null, result: { copies: [{ kept: 208 }], skipped: [], photoErrors: 0, portalSkipped: [] } });
  expect((await job(resumed)).finished_at).not.toBeNull();
  expect(await job(duplicate)).toMatchObject({ processed: 0, total: 3, property_ids: [103, 104, 101].map(id) });
  // Nimic șters, nimic creat, nicio notificare; workerul a fost pornit o dată.
  expect(await count("select 1 from properties")).toBe(before.properties);
  expect(await count("select 1 from development_clone_jobs")).toBe(before.jobs);
  expect(await count("select 1 from notifications")).toBe(0);
  expect(await count("select 1 from kicks")).toBe(before.kicks + 1);
});

it("listă mixtă: intră numai anunțurile fără copie și fără așteptare, în ordinea primită", async () => {
  // 101 are copie, 103 și 105 așteaptă în comenzi deschise ale aceluiași ansamblu.
  const j = await start(30, [109, 101, 108, 103, 107, 105, 108]);
  expect(await job(j)).toMatchObject({ status: "queued", total: 3, processed: 0, property_ids: [109, 108, 107].map(id) });
});

it("listă complet alocată: mesajul, fără comandă nouă și fără pornirea workerului", async () => {
  const jobs = await count("select 1 from development_clone_jobs"), kicks = await count("select 1 from kicks");
  await expect(start(30, [101, 102, 103, 107])).rejects.toThrow(ALL_TAKEN);
  expect(await count("select 1 from development_clone_jobs")).toBe(jobs);
  expect(await count("select 1 from kicks")).toBe(kicks);
});

it("a doua apăsare pentru aceleași anunțuri nu creează dublură", async () => {
  await start(30, [110, 111]);
  await expect(start(30, [111, 110])).rejects.toThrow(ALL_TAKEN);
  expect(await count("select 1 from development_clone_jobs where status='queued' and $1 = any(property_ids)", [id(110)])).toBe(1);
});

it("copie ștearsă: anunțul poate fi alocat din nou", async () => {
  await expect(start(30, [113])).rejects.toThrow(ALL_TAKEN);
  await db.query("update properties set deleted_at=now() where cloned_from_property_id=$1 and development_id=$2", [id(113), id(30)]);
  expect((await job(await start(30, [113]))).property_ids).toEqual([id(113)]);
});

it("același anunț în alt ansamblu este permis", async () => {
  // 103 și 102 așteaptă în comenzi ale ansamblului 30; în ansamblul 31 așteaptă doar 101.
  expect((await job(await start(31, [103, 102, 101]))).property_ids).toEqual([id(103), id(102)]);
});

it("o comandă terminată sau partea deja prelucrată nu mai blochează", async () => {
  // 106 a fost prelucrat în comanda închisă de curățare și nu are copie: poate fi cerut din nou.
  expect((await job(await start(30, [106]))).property_ids).toEqual([id(106)]);
});

it("drepturile și verificările existente rămân", async () => {
  await expect(start(30, [])).rejects.toThrow("Nu ai selectat anunțuri.");
  await expect(start(30, [112], 11)).rejects.toThrow("Nu ai drepturi să editezi acest ansamblu.");
  await as(11, 1);
  await expect(db.query("select development_clone_new_ids($1,$2)", [id(30), [id(112)]])).rejects.toThrow("Nu ai drepturi să editezi acest ansamblu.");
  await svc();
  await db.exec("set role anon");
  await expect(db.query("select development_clone_new_ids($1,$2)", [id(30), [id(112)]])).rejects.toThrow(/permission denied/);
  await svc();
  const acl = await one<{ definer: boolean }>("select prosecdef definer from pg_proc where proname='start_development_clone_job'");
  expect(acl.definer).toBe(false);
});
