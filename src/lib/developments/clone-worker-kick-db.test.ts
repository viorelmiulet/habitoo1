/**
 * AL3 — workerul alocărilor este pornit mereu prin development_clone_kick (așteptare lungă):
 * la eliberarea unei alocări cu anunțuri rămase, la închiderea unei comenzi când alta poate începe
 * și de programarea pe minut, numai când există de lucru. Pe funcțiile reale din migrări (PGlite).
 */
import { beforeAll, beforeEach, afterAll, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const DIR = "drizzle/migrations/";
const AL3 = DIR + "0427_al3_clone_worker_kick.sql";
const OLD_COMMAND = "comanda veche, cu apel direct al rutei";
let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const one = async <T,>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows[0]!;
const kicks = async () => Number((await one<{ n: string }>("select count(*) n from kicks")).n);
type Extra = { status?: string; processed?: number; locked?: string | null; current?: string | null; operation?: string };
const job = async (n: number, dev: number, props: number[], minutesAgo: number, extra: Extra = {}) => {
  const row = { status: "queued", processed: 0, locked: null, current: null, operation: "clone", ...extra };
  await db.exec("set habitoo.development_enqueue='on'");
  await db.query(
    `insert into development_clone_jobs(id,organization_id,development_id,requested_by,property_ids,total,status,processed,locked_until,current_item,operation,created_at,result)
     values($1,$2,$3,$4,$5,$6,$7,$8,${row.locked ? `now()+interval '${row.locked}'` : "null"},$9,$10,now()-make_interval(mins => $11),'{"copies":[],"skipped":[],"photoErrors":0,"portalSkipped":[]}')`,
    [id(n), id(1), id(dev), id(10), props.map(id), props.length, row.status, row.processed, row.current, row.operation, minutesAgo]);
  return id(n);
};
const portalJob = async (n: number, status: string, locked: string | null = null) => {
  await db.query(`insert into development_portal_jobs(id,status,locked_until) values($1,$2,${locked ? `now()+interval '${locked}'` : "null"})`, [id(n), status]);
  return id(n);
};
const state = (j: string) => one<{ status: string; locked_until: string | null }>("select status,locked_until from development_clone_jobs where id=$1", [j]);
/** Rulează exact comanda salvată în programare, ca pg_cron. */
const cronRun = async () => { await db.exec((await one<{ command: string }>("select command from cron.job where jobname='development-clone-worker'")).command); };

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role authenticated;create role anon;create role service_role;create schema auth;create schema cron;
create function auth.uid() returns uuid language sql stable as $$select coalesce(nullif(current_setting('test.uid',true),''),nullif(current_setting('request.jwt.claim.sub',true),''))::uuid$$;
create function current_org() returns uuid language plpgsql stable security definer as $$begin return coalesce(nullif(current_setting('test.org',true),'')::uuid,(select organization_id from profiles where id=auth.uid()));end$$;create function is_org_admin() returns boolean language sql stable as $$select false$$;create table private_listing_imports(property_id uuid,organization_id uuid,imported_by uuid);create table notifications(id uuid primary key default gen_random_uuid(),organization_id uuid,user_id uuid,type text,title text,body text,link text);
create function is_superadmin() returns boolean language sql stable as $$select false$$;create type app_role as enum('superadmin','agency_admin','agent');create function has_role(uuid,app_role) returns boolean language sql stable as $$select false$$;
create sequence property_reference_seq start 5000;create function next_property_reference() returns text language sql security definer as $$select 'HB-'||nextval('property_reference_seq')$$;
create table organizations(id uuid primary key);create table profiles(id uuid primary key,organization_id uuid,is_active boolean);
create table properties(id uuid primary key default gen_random_uuid(),organization_id uuid,reference text,external_id text,source text,title text,assigned_to uuid,deleted_at timestamptz,deleted_by uuid,pre_delete_status text,status text,for_sale boolean,sale_price numeric,sale_currency text,currency text,for_rent boolean,rent_price numeric,rent_currency text,rooms int,features text[],created_at timestamptz default now(),updated_at timestamptz default now(),created_by uuid,updated_by uuid,publish_status text,public_slug text,portal_ready boolean,portal_overrides jsonb);
create table property_images(id uuid primary key default gen_random_uuid(),organization_id uuid,property_id uuid,url text,position int,is_primary boolean,is_confidential boolean,include_in_publish boolean,alt text,width int,height int,storage_path text,source_url text,created_at timestamptz default now(),created_by uuid,updated_by uuid);
create table portal_connections(id uuid primary key,organization_id uuid,portal text,status text,portal_credentials_encrypted text);create table portal_publications(property_id uuid,portal_key text,enabled boolean);create table portal_listings(property_id uuid,portal text,external_id text);create table portal_publish_jobs(status text,contact_update_requested_by uuid);
create function portal_publish_arm() returns void language sql as $$select$$;create function portal_publish_kick() returns void language sql as $$select$$;`);
  for (const f of ["0292_ans1_developments.sql", "0293_ans1_gallery_and_guards.sql", "0294_ans1_batch_summaries.sql", "0295_ans2_storia_primary_market.sql", "0296_ans2_storia_selection_guards.sql", "0297_ans2_storia_cleanup_tracking.sql", "0300_ans4_storia_clone_not_move.sql", "0301_ans4_storia_clone_public_url.sql", "0302_ans5_clone_properties_to_development.sql", "0303_ans6_clone_keeps_publish_status.sql", "0304_ans7_development_clone_jobs.sql", "0305_ans7_clone_kick_grant.sql"]) await db.exec(readFileSync(DIR + f, "utf8"));
  await db.exec(`ALTER TABLE public.development_clone_jobs ADD COLUMN operation text NOT NULL DEFAULT 'clone' CHECK(operation IN ('clone','withdraw','republish','remove'));`);
  await db.exec(readFileSync(DIR + "0398_cl1_clone_job_retry.sql", "utf8"));
  // Tabelele celorlalte lucrări ale rutei, reduse la coloanele citite de programare; pg_cron simulat
  // (ca cel real, o programare cu același nume îi înlocuiește comanda).
  await db.exec(`create table development_portal_jobs(id uuid primary key,status text not null default 'queued',locked_until timestamptz,created_at timestamptz default now());
create table property_export_jobs(id uuid primary key default gen_random_uuid(),status text);
create table immoflux_import_jobs(id uuid primary key default gen_random_uuid(),status text,locked_until timestamptz);
create table property_copy_image_sync_queue(copy_id uuid primary key default gen_random_uuid(),next_attempt_at timestamptz default now(),attempts int default 0,locked_until timestamptz);
create table collaboration_import_images(id uuid primary key default gen_random_uuid(),property_id uuid,status text,next_attempt_at timestamptz default now(),locked_until timestamptz);
create table development_portal_selections(development_id uuid,portal_key text,enabled boolean);
create table cron.job(jobid bigserial primary key,jobname text,schedule text,command text);
create unique index on cron.job(jobname);
create function cron.schedule(text,text,text) returns bigint language sql as $$insert into cron.job(jobname,schedule,command) values($1,$2,$3) on conflict(jobname) do update set schedule=excluded.schedule,command=excluded.command returning jobid$$;
insert into cron.job(jobname,schedule,command) values('development-clone-worker','* * * * *','${OLD_COMMAND}'),('alta-programare','*/5 * * * *','select 1');
create table kicks(at timestamptz default now());
create or replace function public.development_clone_kick() returns void language plpgsql security definer as $$begin
  if current_setting('test.kick_fail',true)='on' then raise exception 'pornirea a eșuat'; end if; insert into public.kicks default values; end$$;`);
  await db.exec(`insert into organizations values('${id(1)}');insert into profiles values('${id(10)}','${id(1)}',true);
insert into developments(id,organization_id,name,assigned_to,status) values('${id(30)}','${id(1)}','Parcul Verde','${id(10)}','active'),('${id(31)}','${id(1)}','Lacul Albastru','${id(10)}','active');
insert into properties(id,organization_id,reference,title,assigned_to,status,market,publish_status) select ('00000000-0000-4000-8000-'||lpad((100+g)::text,12,'0'))::uuid,'${id(1)}','HB-'||(100+g),'A'||g,'${id(10)}','active','secondary','published' from generate_series(1,10) g;`);
  await db.exec(readFileSync(AL3, "utf8"));
});
afterAll(async () => db.close());
beforeEach(async () => {
  await db.exec(`set test.kick_fail='off';set habitoo.development_enqueue='on';delete from development_clone_jobs;delete from development_portal_jobs;delete from property_export_jobs;
delete from immoflux_import_jobs;delete from property_copy_image_sync_queue;delete from collaboration_import_images;delete from development_portal_publications;delete from development_portal_selections;delete from kicks;`);
});

it("migrarea înlocuiește doar programarea alocărilor, păstrează minutul și pornește o dată workerul", async () => {
  const fresh = new PGlite();
  try {
    await fresh.exec(`create schema cron;create table cron.job(jobid bigserial primary key,jobname text,schedule text,command text);
create unique index on cron.job(jobname);
create function cron.schedule(text,text,text) returns bigint language sql as $$insert into cron.job(jobname,schedule,command) values($1,$2,$3) on conflict(jobname) do update set schedule=excluded.schedule,command=excluded.command returning jobid$$;
insert into cron.job(jobname,schedule,command) values('development-clone-worker','* * * * *','${OLD_COMMAND}'),('alta-programare','*/5 * * * *','select 1');
create role authenticated;create role anon;create role service_role;
create table development_clone_jobs(id uuid primary key,status text,locked_until timestamptz,operation text,processed int,total int,current_item jsonb);
create table development_portal_jobs(id uuid primary key,status text,locked_until timestamptz);
create table kicks(n int);create function development_clone_kick() returns void language sql as $$insert into kicks values(1)$$;`);
    await fresh.exec(readFileSync(AL3, "utf8"));
    const jobs = (await fresh.query<{ jobname: string; schedule: string; command: string }>("select jobname,schedule,command from cron.job order by jobname")).rows;
    expect(jobs).toEqual([
      { jobname: "alta-programare", schedule: "*/5 * * * *", command: "select 1" },
      { jobname: "development-clone-worker", schedule: "* * * * *", command: "SELECT public.development_clone_tick()" },
    ]);
    expect((await fresh.query("select 1 from kicks")).rows.length).toBe(1);
  } finally { await fresh.close(); }
});

it("migrarea nu conține jetoane, adrese sau apeluri directe ale rutei", () => {
  const sql = readFileSync(AL3, "utf8");
  expect(sql).not.toMatch(/net\.http_post|Bearer|Authorization|https?:\/\/|eyJ|cron\.job\b|cron\.unschedule/);
  expect(sql).not.toMatch(/DELETE FROM|INSERT INTO|DROP (TABLE|COLUMN)|TRUNCATE/i);
});

it("eliberarea unei alocări cu anunțuri rămase pornește o rulare", async () => {
  const j = await job(201, 30, [101, 102, 103], 5, { status: "running", processed: 1, locked: "2 minutes" });
  await db.query("select development_clone_job_release($1)", [j]);
  expect((await state(j)).locked_until).toBeNull();
  expect(await kicks()).toBe(1);
});

it("un anunț început și neterminat contează ca rămas", async () => {
  const j = await job(202, 30, [101], 5, { status: "running", processed: 1, locked: "2 minutes", current: JSON.stringify({ index: 0 }) });
  await db.query("select development_clone_job_release($1)", [j]);
  expect(await kicks()).toBe(1);
});

it("eliberarea unei alocări fără anunțuri rămase nu pornește nimic", async () => {
  const j = await job(203, 30, [101, 102], 5, { status: "running", processed: 2, locked: "2 minutes" });
  await db.query("select development_clone_job_release($1)", [j]);
  expect((await state(j)).locked_until).toBeNull();
  expect(await kicks()).toBe(0);
});

it("o eliberare care nu a eliberat nimic nu pornește nimic", async () => {
  const notLocked = await job(204, 30, [101, 102], 5, { status: "running", processed: 1 });
  const queued = await job(205, 31, [101, 102], 4, { locked: "2 minutes" });
  await db.query("select development_clone_job_release($1)", [notLocked]);
  await db.query("select development_clone_job_release($1)", [queued]);
  await db.query("select development_clone_job_release($1)", [id(999)]);
  expect((await state(queued)).locked_until).not.toBeNull();
  expect(await kicks()).toBe(0);
});

it("operațiile pe unități și o operație de portaluri deschisă nu primesc a doua pornire", async () => {
  const withdraw = await job(206, 30, [101, 102], 5, { status: "running", processed: 1, locked: "2 minutes", operation: "withdraw" });
  await db.query("select development_clone_job_release($1)", [withdraw]);
  expect((await state(withdraw)).locked_until).toBeNull();
  await portalJob(301, "running", "2 minutes");
  const clone = await job(207, 31, [101, 102], 4, { status: "running", processed: 1, locked: "2 minutes" });
  await db.query("select development_clone_job_release($1)", [clone]);
  expect((await state(clone)).locked_until).toBeNull();
  expect(await kicks()).toBe(0);
});

it("eroarea la pornire lasă comanda eliberată", async () => {
  const j = await job(208, 30, [101, 102], 5, { status: "running", processed: 1, locked: "2 minutes" });
  await db.exec("set test.kick_fail='on'");
  await db.query("select development_clone_job_release($1)", [j]);
  expect(await state(j)).toEqual({ status: "running", locked_until: null });
  expect(await kicks()).toBe(0);
});

it("închiderea unei comenzi cu alta în așteptare pornește o rulare", async () => {
  const first = await job(209, 30, [101], 10, { status: "running", processed: 1, locked: "2 minutes" });
  const waiting = await job(210, 30, [102], 5);
  await db.query("select development_clone_job_finish($1,null)", [first]);
  expect((await state(first)).status).toBe("done");
  expect((await state(waiting)).status).toBe("queued");
  expect(await kicks()).toBe(1);
  expect((await db.query("select 1 from notifications")).rows.length).toBeGreaterThan(0);
});

it("închiderea ultimei comenzi sau cu cealaltă blocată activ nu pornește nimic", async () => {
  const only = await job(211, 30, [101], 10, { status: "running", processed: 1, locked: "2 minutes" });
  await db.query("select development_clone_job_finish($1,null)", [only]);
  const closing = await job(212, 30, [101], 10, { status: "running", processed: 1, locked: "2 minutes" });
  await job(213, 31, [102], 5, { status: "running", locked: "2 minutes" });
  await db.query("select development_clone_job_finish($1,null)", [closing]);
  expect(await kicks()).toBe(0);
});

it("închiderea cu eroare pornește și ea comanda care așteaptă", async () => {
  const failing = await job(214, 30, [101], 10, { status: "running", locked: "2 minutes" });
  await job(215, 31, [102], 5);
  await db.query("select development_clone_job_close($1,'motiv de test')", [failing]);
  expect((await state(failing)).status).toBe("error");
  expect(await kicks()).toBe(1);
});

it("închiderea unei operații de portaluri pornește alocarea care așteaptă", async () => {
  const p = await portalJob(302, "running", "2 minutes");
  await job(216, 30, [101], 5);
  await db.query("update development_portal_jobs set status='done',locked_until=null where id=$1", [p]);
  expect(await kicks()).toBe(1);
});

it("eroarea la pornire nu anulează închiderea", async () => {
  const first = await job(217, 30, [101], 10, { status: "running", processed: 1, locked: "2 minutes" });
  await job(218, 30, [102], 5);
  await db.exec("set test.kick_fail='on'");
  await db.query("select development_clone_job_finish($1,null)", [first]);
  expect((await state(first)).status).toBe("done");
  expect(await kicks()).toBe(0);
});

it("programarea nu pornește ruta când nu e nimic de făcut", async () => {
  await cronRun();
  await job(219, 30, [101], 5, { status: "done" });
  await job(220, 30, [102], 4, { status: "running", locked: "2 minutes" });
  await portalJob(303, "running", "2 minutes");
  await portalJob(304, "error");
  await db.exec(`insert into property_export_jobs(status) values('done'),('running');
insert into immoflux_import_jobs(status,locked_until) values('running',now()+interval '1 minute'),('done',null);
insert into property_copy_image_sync_queue(attempts) values(8);insert into property_copy_image_sync_queue(next_attempt_at) values(now()+interval '1 hour');
insert into collaboration_import_images(property_id,status) values('${id(101)}','done');
insert into development_portal_publications(development_id,organization_id,portal,status,updated_at) values('${id(30)}','${id(1)}','housera','published',now()),('${id(31)}','${id(1)}','housera','withdrawn',now()-interval '1 day');
insert into development_portal_selections values('${id(30)}','housera',true),('${id(31)}','housera',false);`);
  await cronRun();
  expect(await kicks()).toBe(0);
});

it("programarea pornește ruta pentru o comandă în coadă, în lucru cu blocarea expirată sau o operație de portaluri", async () => {
  await job(221, 30, [101], 5);
  await cronRun();
  expect(await kicks()).toBe(1);
  await db.exec("update development_clone_jobs set status='running',locked_until=now()-interval '1 second'");
  await cronRun();
  expect(await kicks()).toBe(2);
  await db.exec("delete from development_clone_jobs");
  await portalJob(305, "queued");
  await cronRun();
  expect(await kicks()).toBe(3);
});

it.each([
  ["un export în coadă", `insert into property_export_jobs(status) values('queued')`],
  ["un import IMMOFLUX de reluat", `insert into immoflux_import_jobs(status,locked_until) values('running',now()-interval '1 second')`],
  ["poze de copiat la o copie din ansamblu", `insert into property_copy_image_sync_queue(attempts) values(0)`],
  ["poze ale unui import din Colaborare", `insert into collaboration_import_images(property_id,status) values('${id(101)}','pending')`],
  ["un ansamblu Housera de verificat", `insert into development_portal_publications(development_id,organization_id,portal,status,updated_at) values('${id(30)}','${id(1)}','housera','published',now()-interval '11 minutes')`],
  ["un ansamblu bifat pe Housera fără stare salvată", `insert into development_portal_selections values('${id(30)}','housera',true)`],
])("programarea pornește în continuare ruta pentru %s", async (_name, sql) => {
  await db.exec(sql);
  await cronRun();
  expect(await kicks()).toBe(1);
});

it("ruta face aceleași lucrări pentru care programarea verifică dacă e ceva de făcut", () => {
  const route = readFileSync("src/routes/api/public/cron/development-clone.ts", "utf8");
  expect([...route.matchAll(/const \{ (\w+) \} = await import\("@\/lib\/[^"]+"\)/g)].map((m) => m[1]).filter((n) => n !== "supabaseAdmin").sort()).toEqual(
    ["runCollaborationImportImageJobs", "runCopyImageSyncJobs", "runDevelopmentCloneJobs", "runImmofluxImportJobs", "runPropertyExportJobs", "sweepHouseraDevelopments"]);
});

it("funcțiile noi nu pot fi apelate de anon sau authenticated", async () => {
  for (const fn of ["development_worker_pending()", "development_route_other_pending()", "development_clone_tick()", "development_clone_job_release(uuid)"]) {
    for (const role of ["anon", "authenticated"]) {
      expect((await one<{ ok: boolean }>("select has_function_privilege($1,$2,'execute') ok", [role, `public.${fn}`])).ok, `${role} ${fn}`).toBe(false);
    }
    expect((await one<{ ok: boolean }>("select has_function_privilege('service_role',$1,'execute') ok", [`public.${fn}`])).ok).toBe(true);
  }
});
