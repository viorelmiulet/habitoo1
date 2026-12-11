/**
 * CL1 — reluarea loturilor de alocare, pe funcțiile reale din migrări (PGlite) și cu lucrătorul real.
 * Primul test rulează parțial un lot cu funcțiile vechi, apoi aplică migrarea CL1.
 */
import { beforeAll, afterAll, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { runCloneJobOnce, type CloneJobDb, type CloneJobItem, type CloneJobRow } from "./clone-jobs";
import { allPortals } from "@/lib/portals/registry";

const CL1 = "drizzle/migrations/0398_cl1_clone_job_retry.sql";
const TIMEOUT = "canceling statement due to statement timeout";
let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const as = async (uid: number, org: number) => db.exec(`reset role;set test.uid='${id(uid)}';set test.org='${id(org)}';set role authenticated;`);
const svc = async () => db.exec(`reset role;set test.uid='';set test.org='';`);
const one = async <T,>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows[0]!;
const call = async <T,>(fn: string, args: unknown[]) => (await one<{ r: T }>(`select ${fn}(${args.map((_, i) => `$${i + 1}`).join(",")}) r`, args)).r;
const start = async (dev: number, props: number[]) => { await as(10, 1); const j = await call<string>("start_development_clone_job", [id(dev), props.map(id)]); await svc(); return j; };
const job = (j: string) => one<{ status: string; processed: number; attempts: number; last_error: string | null; locked_until: string | null; current_item: unknown }>("select status,processed,attempts,last_error,locked_until,current_item from development_clone_jobs where id=$1", [j]);
const copiesOf = async (original: number) => (await db.query("select 1 from properties where cloned_from_property_id=$1", [id(original)])).rows.length;
/** Trece timpul: pauza dintre încercări a expirat. */
const elapse = (j: string) => db.query("update development_clone_jobs set locked_until=now()-interval '1 second' where id=$1 and status='running'", [j]);
/** Proprietatea al cărei titlu e numit aici nu poate fi clonată (eroare ca la depășirea de timp). */
const breakClone = (title: string) => db.exec(`set test.boom='${title}'`);

const worker: CloneJobDb = {
  claim: async () => (await db.query<CloneJobRow>("select * from claim_development_clone_job(120)")).rows[0] ?? null,
  step: (j) => call<CloneJobItem | null>("development_clone_job_step", [j]),
  advance: async (j, i, ps, pe) => { await call("development_clone_job_advance", [j, i, JSON.stringify(ps), pe]); },
  release: async (j) => { await call("development_clone_job_release", [j]); },
  finish: async (j, e) => { await call("development_clone_job_finish", [j, e]); },
  fail: (j, e) => call<"retry" | "error" | "closed">("development_clone_job_fail", [j, e]),
};
const deps = () => ({
  copyFile: async () => true, removeImage: async () => {}, activatedPortals: async () => new Set<string>(), definitions: allPortals,
  developmentPortals: async () => [] as string[], applySelection: async () => [],
});
const run = () => runCloneJobOnce(worker, deps());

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
  for (const f of ["0292_ans1_developments.sql", "0293_ans1_gallery_and_guards.sql", "0294_ans1_batch_summaries.sql", "0295_ans2_storia_primary_market.sql", "0296_ans2_storia_selection_guards.sql", "0297_ans2_storia_cleanup_tracking.sql", "0300_ans4_storia_clone_not_move.sql", "0301_ans4_storia_clone_public_url.sql", "0302_ans5_clone_properties_to_development.sql", "0303_ans6_clone_keeps_publish_status.sql", "0304_ans7_development_clone_jobs.sql", "0305_ans7_clone_kick_grant.sql"]) await db.exec(readFileSync("drizzle/migrations/" + f, "utf8"));
  // Coloana reală din 0306 (operațiunile pe unități împart aceeași coadă).
  await db.exec(`ALTER TABLE public.development_clone_jobs ADD COLUMN operation text NOT NULL DEFAULT 'clone' CHECK(operation IN ('clone','withdraw','republish','remove'));`);
  await db.exec(`insert into organizations values('${id(1)}');insert into profiles values('${id(10)}','${id(1)}',true);
insert into developments(id,organization_id,name,assigned_to,status) values('${id(30)}','${id(1)}','Parcul Verde','${id(10)}','active'),('${id(31)}','${id(1)}','Lacul Albastru','${id(10)}','active');
insert into properties(id,organization_id,reference,title,assigned_to,status,market,publish_status) select ('00000000-0000-4000-8000-'||lpad((100+g)::text,12,'0'))::uuid,'${id(1)}','HB-'||(100+g),'A'||g,'${id(10)}','active','secondary','published' from generate_series(1,30) g;
create function test_boom() returns trigger language plpgsql as $$begin if NEW.cloned_from_property_id is not null and NEW.title=current_setting('test.boom',true) then raise exception '${TIMEOUT}' using errcode='57014'; end if; return NEW; end$$;
create trigger zz_test_boom before insert on properties for each row execute function test_boom();`);
});
afterAll(async () => db.close());

it("un lot început înainte de modificare se termină corect după ea", async () => {
  const j = await start(30, [101, 102, 103]);
  await db.query("select * from claim_development_clone_job(120)");
  const first = await call<CloneJobItem>("development_clone_job_step", [j]);
  await call("development_clone_job_advance", [j, first.index, "[]", 0]);
  await call<CloneJobItem>("development_clone_job_step", [j]); // al doilea element rămâne în curs, ca la o oprire
  expect(await job(j)).toMatchObject({ status: "running", processed: 1 }); expect((await job(j)).current_item).not.toBeNull();
  await db.exec(readFileSync(CL1, "utf8"));
  await elapse(j);
  expect(await run()).toMatchObject({ jobId: j, processed: 2, finished: true });
  expect(await job(j)).toMatchObject({ status: "done", processed: 3, last_error: null });
  expect([await copiesOf(101), await copiesOf(102), await copiesOf(103)]).toEqual([1, 1, 1]);
});

it("o eroare trecătoare lasă lotul deschis, iar la rularea următoare proprietatea e clonată o singură dată", async () => {
  const j = await start(30, [104, 105, 106]);
  await breakClone("A5");
  expect(await run()).toMatchObject({ jobId: j, processed: 1, finished: false });
  const open = await job(j);
  expect(open).toMatchObject({ status: "running", processed: 1, last_error: TIMEOUT, current_item: null });
  expect(await copiesOf(105)).toBe(0);
  expect((await run()).jobId).toBeNull(); // pauză înainte de reluare
  await breakClone(""); await elapse(j);
  expect(await run()).toMatchObject({ jobId: j, processed: 2, finished: true });
  expect(await job(j)).toMatchObject({ status: "done", processed: 3, last_error: null });
  expect([await copiesOf(104), await copiesOf(105), await copiesOf(106)]).toEqual([1, 1, 1]);
  expect((await db.query("select 1 from notifications where body like '%eșuat%'")).rows).toHaveLength(0);
});

it("o întrerupere după clonare reia aceeași proprietate fără a doua copie", async () => {
  const j = await start(30, [107, 108]);
  let broken = true;
  const flaky: CloneJobDb = { ...worker, advance: async (...a) => { if (broken) { broken = false; throw new Error("fetch failed"); } return worker.advance(...a); } };
  expect(await runCloneJobOnce(flaky, deps())).toMatchObject({ processed: 0, finished: false });
  expect(await copiesOf(107)).toBe(1); expect((await job(j)).current_item).not.toBeNull();
  await elapse(j);
  expect(await runCloneJobOnce(flaky, deps())).toMatchObject({ processed: 2, finished: true });
  expect([await copiesOf(107), await copiesOf(108)]).toEqual([1, 1]);
});

it("după mai multe încercări la rând fără progres, lotul se închide cu eroare care numește proprietatea și motivul", async () => {
  const j = await start(30, [109, 110, 111]);
  await breakClone("A10");
  expect(await run()).toMatchObject({ processed: 1, finished: false }); await elapse(j); // rulare cu progres: nu se numără
  const outcomes: boolean[] = [];
  for (let i = 0; i < 5; i++) { outcomes.push((await run()).finished); await elapse(j); }
  await breakClone("");
  expect(outcomes).toEqual([false, false, false, false, true]);
  const closed = await job(j);
  expect(closed).toMatchObject({ status: "error", processed: 1 });
  expect(closed.last_error).toBe("s-a oprit la proprietatea HB-110 (poziția 2 din 3), după 5 încercări la rând fără progres: baza de date nu a răspuns la timp");
  expect([await copiesOf(109), await copiesOf(110), await copiesOf(111)]).toEqual([1, 0, 0]);
  const n = await one<{ title: string; body: string }>("select title,body from notifications where body like '%HB-110%'");
  expect(n.title).toBe("Alocare la ansamblu eșuată"); expect(n.body).toContain("baza de date nu a răspuns la timp"); expect(n.body).toContain("1 copii create");
});

it("un progres între erori repornește numărătoarea încercărilor", async () => {
  const j = await start(30, [112, 113]);
  await breakClone("A12");
  for (let i = 0; i < 4; i++) { expect((await run()).finished).toBe(false); await elapse(j); }
  await breakClone("A13");
  expect(await run()).toMatchObject({ processed: 1, finished: false }); // a 5-a încercare avansează, apoi se lovește de următoarea
  expect(await job(j)).toMatchObject({ status: "running", processed: 1 });
  await breakClone(""); await elapse(j);
  expect((await run()).finished).toBe(true);
  expect(await job(j)).toMatchObject({ status: "done", processed: 2 });
});

it("un lucrător oprit de mai multe ori fără să raporteze închide lotul cu proprietatea la care a rămas", async () => {
  const j = await start(30, [114, 115]);
  for (let i = 0; i < 5; i++) { await db.query("select * from claim_development_clone_job(120)"); await elapse(j); }
  expect(await run()).toMatchObject({ jobId: j, processed: 0, finished: true });
  const closed = await job(j);
  expect(closed.status).toBe("error"); expect(closed.last_error).toContain("HB-114 (poziția 1 din 2)");
  expect(await copiesOf(114)).toBe(0);
});

it("aplicația publicată acum (închide lotul la orice eroare) nu mai închide lotul la o eroare trecătoare", async () => {
  const j = await start(30, [114]);
  await db.query("select * from claim_development_clone_job(120)");
  await call("development_clone_job_finish", [j, TIMEOUT]);
  expect(await job(j)).toMatchObject({ status: "running", last_error: TIMEOUT });
  await elapse(j);
  expect((await run()).finished).toBe(true);
  expect(await job(j)).toMatchObject({ status: "done" }); expect(await copiesOf(114)).toBe(1);
});

it("o proprietate deja alocată e sărită cu „deja în ansamblu”", async () => {
  const j = await start(30, [101, 116]);
  expect((await run()).finished).toBe(true);
  const r = (await one<{ result: { copies: unknown[]; skipped: { original_reference: string; reason: string }[] } }>("select result from development_clone_jobs where id=$1", [j])).result;
  expect(r.skipped).toEqual([expect.objectContaining({ original_reference: "HB-101", reason: "deja în ansamblu" })]);
  expect(r.copies).toHaveLength(1); expect(await copiesOf(101)).toBe(1);
});

it("două loturi pentru același ansamblu nu rulează în paralel, iar al doilea pornește după ce se termină primul", async () => {
  const a = await start(30, [117, 118]);
  const b = await start(30, [119]);
  const c = await start(31, [120]);
  const claim = async () => (await worker.claim())?.id ?? null;
  expect(await claim()).toBe(a);
  expect(await claim()).toBe(c); // alt ansamblu nu așteaptă
  expect(await claim()).toBeNull(); // al doilea lot al aceluiași ansamblu stă la rând
  await call("development_clone_job_fail", [a, TIMEOUT]); await elapse(c);
  expect(await claim()).toBe(c); // primul e în pauză după o eroare: al doilea tot așteaptă
  await call("development_clone_job_finish", [c, null]);
  expect((await job(b)).status).toBe("queued");
  await elapse(a);
  expect(await run()).toMatchObject({ jobId: a, finished: true });
  expect(await run()).toMatchObject({ jobId: b, processed: 1, finished: true }); // pornește singur, la rularea următoare
  expect(await job(b)).toMatchObject({ status: "done", processed: 1 }); expect(await copiesOf(119)).toBe(1);
});

it("operațiunile pe unități din aceeași coadă nu așteaptă după un lot de alocare", async () => {
  const a = await start(30, [121]);
  await db.query("insert into development_clone_jobs(organization_id,development_id,requested_by,property_ids,total,operation) values($1,$2,$3,$4,1,'withdraw')", [id(1), id(30), id(10), [id(121)]]);
  expect((await worker.claim())?.id).toBe(a);
  expect((await db.query<{ operation: string }>("select operation from claim_development_clone_job(120)")).rows[0]?.operation).toBe("withdraw");
});
