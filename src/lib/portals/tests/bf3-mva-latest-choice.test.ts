/**
 * BF3 — mvaimobiliare urmează regula „ultima alegere câștigă” și preferința imoradar24 nu mai atinge bifa.
 * PostgreSQL izolat (PGlite), date inventate; niciun portal nu este apelat.
 */
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/review-demo.server", () => ({ reviewDemoRefusal: async () => null }));
vi.mock("../publish-schedule.server", () => ({ cancelActiveSchedules: async () => undefined }));
vi.mock("../slots.server", () => ({ ensurePortalSlotAvailable: async () => ({ ok: true }) }));

import { enqueuePublishJobsForOrg, saveImoradarPreference } from "../publish-enqueue.server";
import type { PublishJobRow } from "../publish-jobs.server";
import { runMvaWithdrawalJob } from "../mvaimobiliare/withdraw.server";

const ORG = "11111111-1111-4111-8111-111111111111";
const PROP = "22222222-2222-4222-8222-222222222222";
const AGENT = "33333333-3333-4333-8333-333333333333";
const SYNC = "55555555-5555-4555-8555-555555555555";
const MVA = "mvaimobiliare";
const migration = (name: string) => readFileSync(new URL(`../../../../drizzle/migrations/${name}.sql`, import.meta.url), "utf8");

const setup = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TABLE properties(id uuid PRIMARY KEY, organization_id uuid, reference text, status text, publish_status text, deleted_at timestamptz, development_withdrawn_at timestamptz, created_by uuid, assigned_to uuid, updated_by uuid);
  CREATE TABLE portal_connections(organization_id uuid, portal text, portal_credentials_encrypted text);
  CREATE TABLE portal_publications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, property_id uuid, portal_key text, enabled boolean, external_ref text, updated_by uuid, created_by uuid,
    status text DEFAULT 'synced', withdrawn_at timestamptz, promoted boolean DEFAULT false, imobiliare_mode text, imoradar_opt_out boolean, UNIQUE (organization_id, property_id, portal_key));
  CREATE TABLE portal_listings(organization_id uuid, property_id uuid, portal text, external_id text, status text);
  CREATE TABLE audit_logs(organization_id uuid, actor_id uuid, action text, entity text, entity_id uuid, old_values jsonb, new_values jsonb, created_by uuid);
  CREATE TABLE portal_publish_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, property_id uuid, portal_key text, enabled boolean, sync_existing boolean,
    requested_by uuid NOT NULL, superadmin boolean, operation text DEFAULT 'apply', promoted boolean, imobiliare_promotions jsonb, imobiliare_mode text, ofera_intent text,
    status text DEFAULT 'queued', attempts integer DEFAULT 0, next_attempt_at timestamptz DEFAULT now(), locked_at timestamptz, claim_token uuid, cancelled_at timestamptz,
    result_ok boolean, result_action text, result_message text, finished_at timestamptz, contact_update_requested_by uuid, followup_at timestamptz,
    republish_batch_id uuid, mva_sync_id uuid, created_at timestamptz DEFAULT now());
  CREATE UNIQUE INDEX active_jobs ON portal_publish_jobs(property_id,portal_key) WHERE status IN ('queued','running');
  CREATE FUNCTION portal_publish_arm() RETURNS void LANGUAGE plpgsql AS 'BEGIN RETURN; END';
  CREATE FUNCTION close_stale_portal_publish_jobs(_org uuid) RETURNS void LANGUAGE plpgsql AS 'BEGIN RETURN; END';
  CREATE FUNCTION start_portal_publish_jobs(_org uuid, _property uuid, _actor uuid, _superadmin boolean, _sync_existing boolean, _jobs jsonb) RETURNS text[] LANGUAGE sql AS 'SELECT ARRAY[]::text[]';
  INSERT INTO properties VALUES('${PROP}','${ORG}','HB-TEST-2','active','published',NULL,NULL,'${AGENT}',NULL,'${AGENT}');
  INSERT INTO portal_connections VALUES('${ORG}','${MVA}','fixture-encrypted');
  INSERT INTO portal_listings VALUES('${ORG}','${PROP}','${MVA}','HB-PUBLISHED-ID','published');
  INSERT INTO portal_publications(organization_id,property_id,portal_key,enabled,external_ref,updated_by,created_by) VALUES
    ('${ORG}','${PROP}','${MVA}',true,'HB-TEST-2','${AGENT}','${AGENT}'), ('${ORG}','${PROP}','imobiliare_ro',true,NULL,'${AGENT}','${AGENT}');
`;

let db: PGlite;
beforeEach(async () => {
  db = new PGlite();
  await db.exec(setup);
  for (const m of ["0350_mva_durable_withdrawals", "0351_mva_withdraw_queue_snapshot", "0380_portal_deselect_at_enqueue", "0382_publish_enqueue_lock_order",
    "0479_bf2_latest_portal_choice_wins", "0480_bf3_mva_latest_choice_wins", "0481_bf3_mva_queued_choice_cleanup"]) await db.exec(migration(m));
});
afterEach(async () => { await db.close(); });

type Answer = { queued: string[]; covered: string[]; later_off: string[]; later_on: string[] };
type Job = { status: string; enabled: boolean; result_action: string | null; next_choice_enabled: boolean | null; mva_withdraw_idstr: string | null; mva_sync_id: string | null; pending: boolean };
const start = async (enabled: boolean, extra: Record<string, unknown> = {}) =>
  (await db.query<{ a: Answer }>("SELECT start_portal_publish_jobs_detailed($1,$2,$3,false,true,$4,true) a", [ORG, PROP, AGENT, JSON.stringify([{ portal_key: MVA, enabled, ...extra }])])).rows[0]!.a;
const jobs = async () => (await db.query<Job>(
  `SELECT status,enabled,result_action,next_choice_enabled,mva_withdraw_idstr,mva_sync_id,(mva_withdraw_requested_at IS NOT NULL) AS pending
     FROM portal_publish_jobs WHERE portal_key='${MVA}' ORDER BY created_at, (status IN ('queued','running')), id`)).rows;
const active = async () => (await jobs()).filter((j) => j.status === "queued" || j.status === "running");
const withdrawals = async () => (await jobs()).filter((j) => !j.enabled && j.result_action !== "cancelled");
const publication = async (portal = MVA) => (await db.query<{ enabled: boolean; status: string }>("SELECT enabled,status FROM portal_publications WHERE portal_key=$1", [portal])).rows[0];
const claim = () => db.exec("UPDATE portal_publish_jobs SET status='running', locked_at=now(), claim_token=gen_random_uuid(), attempts=attempts+1 WHERE status='queued'");
const finish = (status: "done" | "error" | "queued") => db.exec(`UPDATE portal_publish_jobs SET status='${status}', locked_at=NULL, claim_token=NULL, result_ok=${status === "done"}, finished_at=${status === "queued" ? "NULL" : "now()"} WHERE status='running'`);
const jobTicksAgain = () => db.exec(`UPDATE portal_publications SET enabled=true, status='pending', withdrawn_at=NULL WHERE portal_key='${MVA}'`);
const NONE: Answer = { queued: [], covered: [], later_off: [], later_on: [] };

describe("BF3 — debifare mvaimobiliare peste un job de publicare", () => {
  it("jobul în coadă devine retragerea, pe loc, cu identificatorul publicat păstrat", async () => {
    await start(true);
    expect(await start(false)).toEqual({ ...NONE, queued: [MVA] });
    expect(await jobs()).toEqual([expect.objectContaining({ status: "queued", enabled: false, mva_withdraw_idstr: "HB-PUBLISHED-ID", next_choice_enabled: null })]);
    expect(await publication()).toEqual({ enabled: false, status: "disabled" });
    expect((await db.query("SELECT action,new_values FROM audit_logs")).rows).toEqual([{ action: "portal.selection_disabled", new_values: { portal: MVA, selected: false } }]);
  });

  it("jobul din sincronizare aflat în coadă își păstrează locul în sincronizare", async () => {
    await db.exec(`INSERT INTO portal_publish_jobs(organization_id,property_id,portal_key,enabled,sync_existing,requested_by,superadmin,mva_sync_id) VALUES('${ORG}','${PROP}','${MVA}',true,true,'${AGENT}',true,'${SYNC}')`);
    await start(false);
    expect(await jobs()).toEqual([expect.objectContaining({ status: "queued", enabled: false, mva_sync_id: SYNC, mva_withdraw_idstr: "HB-PUBLISHED-ID" })]);
    // Bifare din nou: același rând redevine publicare, tot în sincronizare.
    expect(await start(true)).toEqual({ ...NONE, queued: [MVA] });
    expect(await jobs()).toEqual([expect.objectContaining({ status: "queued", enabled: true, mva_sync_id: SYNC, pending: false })]);
  });

  it.each(["done", "error", "queued"] as const)("jobul în lucru terminat cu „%s”: debifare salvată imediat, o singură retragere după el", async (end) => {
    await start(true);
    await claim();
    expect(await start(false)).toEqual({ ...NONE, later_off: [MVA] });
    expect(await publication()).toEqual({ enabled: false, status: "disabled" });
    expect(await active()).toEqual([expect.objectContaining({ status: "running", enabled: true, next_choice_enabled: false, pending: true, mva_withdraw_idstr: "HB-PUBLISHED-ID" })]);
    // Publicarea în lucru nu mai poate rebifa portalul.
    await jobTicksAgain();
    expect(await publication()).toEqual({ enabled: false, status: "disabled" });
    await finish(end);
    expect(await active()).toEqual([expect.objectContaining({ status: "queued", enabled: false, mva_withdraw_idstr: "HB-PUBLISHED-ID", next_choice_enabled: null })]);
    // Retragerea rulează și se termină: cele două mecanisme nu au înscris-o de două ori.
    await claim();
    await finish("done");
    expect(await active()).toEqual([]);
    expect(await withdrawals()).toHaveLength(1);
  });

  it("identificatorul salvat la debifare rămâne chiar dacă referința anunțului se schimbă până pornește retragerea", async () => {
    await start(true);
    await claim();
    await start(false);
    await db.exec(`UPDATE properties SET reference='HB-RENAMED'; UPDATE portal_listings SET external_id=NULL`);
    await finish("done");
    expect(await active()).toEqual([expect.objectContaining({ enabled: false, mva_withdraw_idstr: "HB-PUBLISHED-ID" })]);
  });

  it("retragerea ajunge la portal o singură dată, cu identificatorul păstrat", async () => {
    await start(true);
    await claim();
    await start(false);
    await finish("done");
    const row = (await db.query<{ mva_withdraw_idstr: string }>("SELECT mva_withdraw_idstr FROM portal_publish_jobs WHERE status='queued'")).rows;
    expect(row).toHaveLength(1);
    const admin = { from(table: string) {
      const where: string[] = []; const args: unknown[] = []; let cols = "*";
      const q = { select(c: string) { cols = c; return q; }, eq(col: string, v: unknown) { args.push(v); where.push(`${col}=$${args.length}`); return q; },
        maybeSingle: async () => ({ data: (await db.query(`SELECT ${cols} FROM ${table} WHERE ${where.join(" AND ")}`, args)).rows[0] ?? null, error: null }) };
      return q;
    } };
    const execute = vi.fn(async () => ({ ok: true }));
    const job: PublishJobRow = { id: "j", organization_id: ORG, property_id: PROP, portal_key: MVA, enabled: false, promoted: null, sync_existing: false,
      requested_by: AGENT, superadmin: true, attempts: 1, mva_withdraw_idstr: row[0]!.mva_withdraw_idstr };
    expect(await runMvaWithdrawalJob(admin, job, execute as never)).toMatchObject({ ok: true, action: "withdrawn" });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledWith(expect.objectContaining({ portalId: MVA, action: "withdraw", mvaWithdrawIdstr: "HB-PUBLISHED-ID" }));
  });

  it("fără cheie API (agenție pe feed): debifarea se salvează și urmează o singură retragere din regula comună", async () => {
    await db.exec("DELETE FROM portal_connections");
    await start(true);
    await claim();
    expect(await start(false)).toEqual({ ...NONE, later_off: [MVA] });
    expect(await publication()).toEqual({ enabled: false, status: "disabled" });
    await finish("done");
    expect(await active()).toEqual([expect.objectContaining({ status: "queued", enabled: false })]);
    expect(await withdrawals()).toHaveLength(1);
  });
});

describe("BF3 — bifare mvaimobiliare peste o retragere activă", () => {
  beforeEach(async () => { await start(false); });

  it("retragerea în coadă redevine publicare, pe loc", async () => {
    expect(await start(true)).toEqual({ ...NONE, queued: [MVA] });
    expect(await jobs()).toEqual([expect.objectContaining({ status: "queued", enabled: true })]);
  });

  it("retragerea în lucru: publicarea pornește o singură dată după ea", async () => {
    await claim();
    expect(await start(true)).toEqual({ ...NONE, later_on: [MVA] });
    await finish("done");
    expect(await active()).toEqual([expect.objectContaining({ status: "queued", enabled: true })]);
    await claim();
    await finish("done");
    expect(await active()).toEqual([]);
    expect(await jobs()).toHaveLength(2);
  });
});

describe("BF3 — debifare, bifare, debifare rapidă", () => {
  it("peste un job în lucru: rezultatul final este o singură retragere", async () => {
    await start(true);
    await claim();
    await start(false);
    // Bifare din nou: retragerea în așteptare a mecanismului mva este anulată, urmează o publicare.
    expect(await start(true)).toEqual({ ...NONE, covered: [MVA] });
    expect((await active())[0]).toMatchObject({ status: "running", next_choice_enabled: true, pending: false });
    expect((await start(false, { only_if_active: true })).later_off).toEqual([MVA]);
    expect((await active())[0]).toMatchObject({ status: "running", next_choice_enabled: false, pending: true });
    await finish("done");
    expect(await active()).toEqual([expect.objectContaining({ status: "queued", enabled: false, mva_withdraw_idstr: "HB-PUBLISHED-ID" })]);
    await claim();
    await finish("done");
    expect(await active()).toEqual([]);
    expect(await withdrawals()).toHaveLength(1);
    expect(await publication()).toEqual({ enabled: false, status: "disabled" });
  });

  it("debifare apoi bifare peste un job în lucru: urmează o publicare, nicio retragere", async () => {
    await start(true);
    await claim();
    await start(false);
    await start(true);
    await finish("done");
    expect(await active()).toEqual([expect.objectContaining({ status: "queued", enabled: true })]);
    expect(await withdrawals()).toEqual([]);
  });

  it("peste un job în coadă: rămâne un singur rând, de retragere", async () => {
    await start(true);
    await start(false);
    await start(true);
    await start(false, { only_if_active: true });
    expect(await jobs()).toEqual([expect.objectContaining({ status: "queued", enabled: false, mva_withdraw_idstr: "HB-PUBLISHED-ID" })]);
    expect(await publication()).toEqual({ enabled: false, status: "disabled" });
  });

  it("un anunț care nu mai poate fi publicat își păstrează retragerea în așteptare la o nouă bifare", async () => {
    await start(true);
    await claim();
    await start(false);
    await db.exec("UPDATE properties SET status='sold'");
    expect(await start(true)).toEqual(NONE);
    await finish("done");
    expect(await active()).toEqual([expect.objectContaining({ enabled: false })]);
  });
});

describe("BF3 — retragerile pornite de mecanismul mvaimobiliare rămân ale lui", () => {
  it("anunț vândut cât publicarea rulează: o singură retragere după ea", async () => {
    await start(true);
    await claim();
    await db.exec("UPDATE properties SET status='sold'");
    expect((await active())[0]).toMatchObject({ pending: true, next_choice_enabled: null });
    await finish("done");
    expect(await active()).toEqual([expect.objectContaining({ enabled: false, mva_withdraw_idstr: "HB-PUBLISHED-ID" })]);
    expect(await withdrawals()).toHaveLength(1);
  });

  it("debifarea fără job activ: un job de retragere cu referința păstrată, ca înainte", async () => {
    expect(await start(false)).toEqual({ ...NONE, queued: [MVA] });
    expect(await jobs()).toEqual([expect.objectContaining({ status: "queued", enabled: false, mva_withdraw_idstr: "HB-PUBLISHED-ID" })]);
  });
});

describe("BF3 — prin „Publică” și preferința imoradar24", () => {
  const admin = () => ({
    from(table: string) {
      const where: string[] = []; const args: unknown[] = []; let cols = "*"; let patch: Record<string, unknown> | null = null;
      const q = {
        select(c: string) { cols = c; return q; },
        update(values: Record<string, unknown>) { patch = values; return q; },
        insert: async (row: Record<string, unknown>) => {
          const keys = Object.keys(row);
          try { await db.query(`INSERT INTO ${table}(${keys.join(",")}) VALUES(${keys.map((_, i) => `$${i + 1}`).join(",")})`, keys.map((k) => row[k])); return { error: null }; }
          catch (error) { return { error }; }
        },
        eq(col: string, value: unknown) { args.push(value); where.push(`${col}=$${args.length}`); return q; },
        then(resolve: (v: { data: unknown[]; error: null }) => unknown, reject?: (e: unknown) => unknown) {
          if (patch) {
            const keys = Object.keys(patch); const base = args.length;
            return db.query(`UPDATE ${table} SET ${keys.map((k, i) => `${k}=$${base + i + 1}`).join(",")} WHERE ${where.join(" AND ")}`, [...args, ...keys.map((k) => patch![k])])
              .then(() => resolve({ data: [], error: null }), reject);
          }
          return db.query(`SELECT ${cols} FROM ${table} WHERE ${where.join(" AND ")}`, args).then((r) => resolve({ data: r.rows, error: null }), reject);
        },
      };
      return q;
    },
    rpc: async (name: string, a: Record<string, unknown>) => {
      const r = await db.query<{ a: unknown }>(`SELECT ${name}($1,$2,$3,$4,$5,$6,$7) a`, [a["_org"], a["_property"], a["_actor"], a["_superadmin"], a["_sync_existing"], JSON.stringify(a["_jobs"]), a["_deselect_now"]]);
      return { data: r.rows[0]!.a, error: null };
    },
  });
  const publish = (portalId: string, enabled: boolean, extra: Record<string, unknown> = {}) => enqueuePublishJobsForOrg({ organizationId: ORG, superadmin: true, actorId: AGENT, loadAdmin: async () => admin(),
    activatedPortalIds: async () => new Set<string>(), data: { propertyId: PROP, syncExisting: true, selections: [{ portalId, enabled, ...extra }] } });

  it("debifarea mvaimobiliare peste o publicare în lucru este acceptată, cu textul comun", async () => {
    await publish(MVA, true);
    await claim();
    const out = await publish(MVA, false);
    expect(out.results).toEqual([expect.objectContaining({ portalId: MVA, queued: true, message: expect.stringMatching(/: se retrage imediat ce se termină publicarea în curs\.$/) })]);
    expect(await publication()).toEqual({ enabled: false, status: "disabled" });
  });

  it("a treia cerere (debifare repetată) ajunge la coadă și pentru mvaimobiliare", async () => {
    await publish(MVA, true);
    await claim();
    await publish(MVA, false);
    await publish(MVA, true);
    expect((await publish(MVA, false)).results).toEqual([expect.objectContaining({ queued: true })]);
    await finish("done");
    expect(await active()).toEqual([expect.objectContaining({ enabled: false })]);
  });

  it("preferința imoradar24 se salvează fără să rescrie bifa unui rând debifat între timp", async () => {
    // Bifa citită cu o clipă înainte era „bifat”; între timp portalul a fost debifat.
    await db.exec("UPDATE portal_publications SET enabled=false, status='disabled' WHERE portal_key='imobiliare_ro'");
    expect(await saveImoradarPreference(admin(), { organizationId: ORG, propertyId: PROP, actorId: AGENT, optOut: true, exists: true })).toBe(false);
    expect((await db.query("SELECT enabled,status,imoradar_opt_out FROM portal_publications WHERE portal_key='imobiliare_ro'")).rows).toEqual([{ enabled: false, status: "disabled", imoradar_opt_out: true }]);
  });

  it("preferința imoradar24 nu debifează un rând bifat și creează rândul lipsă ca nebifat", async () => {
    await saveImoradarPreference(admin(), { organizationId: ORG, propertyId: PROP, actorId: AGENT, optOut: true, exists: true });
    expect((await db.query("SELECT enabled,imoradar_opt_out FROM portal_publications WHERE portal_key='imobiliare_ro'")).rows).toEqual([{ enabled: true, imoradar_opt_out: true }]);
    // Rândul a apărut între citire și scriere: inserarea este refuzată, bifa rămâne, preferința se salvează.
    await saveImoradarPreference(admin(), { organizationId: ORG, propertyId: PROP, actorId: AGENT, optOut: false, exists: false });
    expect((await db.query("SELECT enabled,imoradar_opt_out FROM portal_publications WHERE portal_key='imobiliare_ro'")).rows).toEqual([{ enabled: true, imoradar_opt_out: false }]);
    await db.exec("DELETE FROM portal_publications WHERE portal_key='imobiliare_ro'");
    await saveImoradarPreference(admin(), { organizationId: ORG, propertyId: PROP, actorId: AGENT, optOut: true, exists: false });
    expect((await db.query("SELECT enabled,imoradar_opt_out FROM portal_publications WHERE portal_key='imobiliare_ro'")).rows).toEqual([{ enabled: false, imoradar_opt_out: true }]);
  });

  it("„Publică” pe Imobiliare.ro cu alegerea imoradar24 scrie numai preferința", async () => {
    const writes: Record<string, unknown>[] = [];
    const base = admin();
    const spy = { ...base, from(table: string) {
      const q = base.from(table); const update = q.update.bind(q); const insert = q.insert.bind(q);
      q.update = (values: Record<string, unknown>) => { if (table === "portal_publications") writes.push(values); return update(values); };
      q.insert = async (row: Record<string, unknown>) => { if (table === "portal_publications") writes.push(row); return insert(row); };
      return q;
    } };
    const out = await enqueuePublishJobsForOrg({ organizationId: ORG, superadmin: true, actorId: AGENT, loadAdmin: async () => spy, activatedPortalIds: async () => new Set<string>(),
      data: { propertyId: PROP, syncExisting: true, selections: [{ portalId: "imobiliare_ro", enabled: true, imobiliarePromotions: { promote_imoradar: false } }] } });
    expect(out.results).toEqual([expect.objectContaining({ portalId: "imobiliare_ro", queued: true })]);
    expect(writes).toEqual([{ imoradar_opt_out: true, updated_by: AGENT }]);
    expect(await publication("imobiliare_ro")).toEqual({ enabled: true, status: "synced" });
  });
});
