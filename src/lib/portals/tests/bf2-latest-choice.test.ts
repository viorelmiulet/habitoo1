/**
 * BF2 — ultima alegere a agentului câștigă peste un job activ de publicare.
 * PostgreSQL izolat (PGlite), date inventate; niciun portal nu este apelat.
 */
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/review-demo.server", () => ({ reviewDemoRefusal: async () => null }));
vi.mock("../publish-schedule.server", () => ({ cancelActiveSchedules: async () => undefined }));
vi.mock("../slots.server", () => ({ ensurePortalSlotAvailable: async () => ({ ok: true }) }));

import { enqueuePublishJobsForOrg, laterChoiceMessage } from "../publish-enqueue.server";
import { supersededByNewerChoice } from "../publish-jobs.server";

const ORG = "11111111-1111-4111-8111-111111111111";
const PROP = "22222222-2222-4222-8222-222222222222";
const AGENT = "33333333-3333-4333-8333-333333333333";
const OTHER = "44444444-4444-4444-8444-444444444444";
const migration = (name: string) => readFileSync(new URL(`../../../../drizzle/migrations/${name}.sql`, import.meta.url), "utf8");

const setup = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TABLE properties(id uuid PRIMARY KEY, organization_id uuid, reference text, status text, publish_status text, deleted_at timestamptz, development_withdrawn_at timestamptz, created_by uuid, assigned_to uuid, updated_by uuid);
  CREATE TABLE portal_connections(organization_id uuid, portal text, portal_credentials_encrypted text);
  CREATE TABLE portal_publications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, property_id uuid, portal_key text, enabled boolean, external_ref text, updated_by uuid, created_by uuid,
    status text DEFAULT 'synced', withdrawn_at timestamptz, promoted boolean DEFAULT false, imobiliare_mode text, UNIQUE (organization_id, property_id, portal_key));
  CREATE TABLE portal_listings(organization_id uuid, property_id uuid, portal text, external_id text, status text);
  CREATE TABLE audit_logs(organization_id uuid, actor_id uuid, action text, entity text, entity_id uuid, old_values jsonb, new_values jsonb, created_by uuid);
  CREATE TABLE arm_calls(at timestamptz DEFAULT now());
  CREATE TABLE portal_publish_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, property_id uuid, portal_key text, enabled boolean, sync_existing boolean,
    requested_by uuid NOT NULL, superadmin boolean, operation text DEFAULT 'apply', promoted boolean, imobiliare_promotions jsonb, imobiliare_mode text, ofera_intent text,
    status text DEFAULT 'queued', attempts integer DEFAULT 0, next_attempt_at timestamptz DEFAULT now(), locked_at timestamptz, claim_token uuid, cancelled_at timestamptz,
    result_ok boolean, result_action text, result_message text, finished_at timestamptz, contact_update_requested_by uuid, followup_at timestamptz,
    republish_batch_id uuid, mva_sync_id uuid, created_at timestamptz DEFAULT now());
  CREATE UNIQUE INDEX active_jobs ON portal_publish_jobs(property_id,portal_key) WHERE status IN ('queued','running');
  CREATE FUNCTION portal_publish_arm() RETURNS void LANGUAGE plpgsql AS 'BEGIN INSERT INTO arm_calls DEFAULT VALUES; END';
  CREATE FUNCTION close_stale_portal_publish_jobs(_org uuid) RETURNS void LANGUAGE plpgsql AS 'BEGIN RETURN; END';
  CREATE FUNCTION start_portal_publish_jobs(_org uuid, _property uuid, _actor uuid, _superadmin boolean, _sync_existing boolean, _jobs jsonb) RETURNS text[] LANGUAGE sql AS 'SELECT ARRAY[]::text[]';
  INSERT INTO properties VALUES('${PROP}','${ORG}','HB-TEST-1','active','published',NULL,NULL,'${AGENT}',NULL,'${AGENT}');
  INSERT INTO portal_connections VALUES('${ORG}','mvaimobiliare','fixture-encrypted');
  INSERT INTO portal_publications(organization_id,property_id,portal_key,enabled,external_ref,updated_by,created_by) VALUES
    ('${ORG}','${PROP}','housera',true,NULL,'${AGENT}','${AGENT}'), ('${ORG}','${PROP}','mvaimobiliare',true,'HB-TEST-1','${AGENT}','${AGENT}');
`;

let db: PGlite;
beforeEach(async () => {
  db = new PGlite();
  await db.exec(setup);
  // Aceleași migrări ca în producție: mecanismul mvaimobiliare, debifarea la înscriere, apoi BF2.
  for (const m of ["0350_mva_durable_withdrawals", "0351_mva_withdraw_queue_snapshot", "0380_portal_deselect_at_enqueue", "0382_publish_enqueue_lock_order", "0479_bf2_latest_portal_choice_wins"]) await db.exec(migration(m));
});
afterEach(async () => { await db.close(); });

type Answer = { queued: string[]; covered: string[]; later_off: string[]; later_on: string[] };
const start = async (enabled: boolean, extra: Record<string, unknown> = {}, portal = "housera", actor = AGENT, conn: PGlite = db) =>
  (await conn.query<{ a: Answer }>("SELECT start_portal_publish_jobs_detailed($1,$2,$3,false,true,$4,true) a", [ORG, PROP, actor, JSON.stringify([{ portal_key: portal, enabled, ...extra }])])).rows[0]!.a;
const jobs = async (portal = "housera") => (await db.query<{ status: string; enabled: boolean; result_action: string | null; next_choice_enabled: boolean | null; requested_by: string }>(
  "SELECT status,enabled,result_action,next_choice_enabled,requested_by FROM portal_publish_jobs WHERE portal_key=$1 ORDER BY created_at, (status IN ('queued','running')), id", [portal])).rows;
const active = async (portal = "housera") => (await jobs(portal)).filter((j) => j.status === "queued" || j.status === "running");
const publication = async (portal = "housera") => (await db.query<{ enabled: boolean; status: string }>("SELECT enabled,status FROM portal_publications WHERE portal_key=$1", [portal])).rows[0];
/** Lucrătorul preia jobul activ. */
const claim = () => db.exec("UPDATE portal_publish_jobs SET status='running', locked_at=now(), claim_token=gen_random_uuid(), attempts=attempts+1 WHERE status='queued'");
/** Lucrătorul închide jobul în lucru, ca `finish_portal_publish_job`. */
const finish = (status: "done" | "error" | "queued") => db.exec(`UPDATE portal_publish_jobs SET status='${status}', locked_at=NULL, claim_token=NULL, result_ok=${status === "done"}, finished_at=${status === "queued" ? "NULL" : "now()"} WHERE status='running'`);
/** Ce scrie un job de publicare când pornește: bifa salvată din nou. */
const jobTicksAgain = () => db.exec("UPDATE portal_publications SET enabled=true, status='pending', withdrawn_at=NULL WHERE portal_key='housera'");

describe("BF2 — retragere cerută peste un job de publicare", () => {
  it("jobul încă în coadă este închis fără publicare și înlocuit cu o retragere", async () => {
    expect((await start(true)).queued).toEqual(["housera"]);
    const answer = await start(false);
    expect(answer).toEqual({ queued: ["housera"], covered: [], later_off: [], later_on: [] });
    expect(await jobs()).toEqual([
      expect.objectContaining({ status: "done", enabled: true, result_action: "cancelled" }),
      expect.objectContaining({ status: "queued", enabled: false }),
    ]);
    expect(await publication()).toEqual({ enabled: false, status: "disabled" });
  });

  it("jobul în lucru: debifarea se salvează imediat, retragerea pornește o singură dată după terminarea cu succes", async () => {
    await start(true);
    await claim();
    const answer = await start(false);
    expect(answer).toEqual({ queued: [], covered: [], later_off: ["housera"], later_on: [] });
    expect(await publication()).toEqual({ enabled: false, status: "disabled" });
    expect(await active()).toEqual([expect.objectContaining({ status: "running", enabled: true, next_choice_enabled: false })]);
    // Jobul care rulează încearcă să rebifeze portalul: alegerea agentului rămâne.
    await jobTicksAgain();
    expect(await publication()).toEqual({ enabled: false, status: "disabled" });
    await finish("done");
    expect(await active()).toEqual([expect.objectContaining({ status: "queued", enabled: false, requested_by: AGENT })]);
    // Retragerea rulează și se termină: nimic nu mai pornește după ea.
    await claim();
    await finish("done");
    expect(await active()).toEqual([]);
    expect((await jobs()).length).toBe(2);
    expect(await publication()).toEqual({ enabled: false, status: "disabled" });
  });

  it("jobul în lucru terminat cu eroare: retragerea pornește la fel", async () => {
    await start(true);
    await claim();
    await start(false);
    await finish("error");
    expect(await active()).toEqual([expect.objectContaining({ status: "queued", enabled: false })]);
    expect(await publication()).toEqual({ enabled: false, status: "disabled" });
  });

  it("jobul în lucru trimis la reîncercare nu mai publică: este închis și urmat de retragere", async () => {
    await start(true);
    await claim();
    await start(false);
    await finish("queued");
    expect(await jobs()).toEqual([
      expect.objectContaining({ status: "done", enabled: true, result_action: "cancelled" }),
      expect.objectContaining({ status: "queued", enabled: false }),
    ]);
  });

  it("fără o alegere mai nouă, jobul terminat nu pornește nimic și poate rebifa", async () => {
    await start(true);
    await claim();
    await db.exec("UPDATE portal_publications SET enabled=false, status='disabled' WHERE portal_key='housera'");
    await jobTicksAgain();
    expect(await publication()).toEqual({ enabled: true, status: "pending" });
    await finish("done");
    expect(await active()).toEqual([]);
  });
});

describe("BF2 — publicare cerută peste o retragere activă", () => {
  beforeEach(async () => { await start(false); });

  it("retragerea încă în coadă este înlocuită cu publicarea", async () => {
    const answer = await start(true);
    expect(answer.queued).toEqual(["housera"]);
    expect(await jobs()).toEqual([
      expect.objectContaining({ status: "done", enabled: false, result_action: "cancelled" }),
      expect.objectContaining({ status: "queued", enabled: true }),
    ]);
  });

  it("retragerea în lucru: publicarea pornește o singură dată după ea, cu opțiunile cerute", async () => {
    await claim();
    const answer = await start(true, { promoted: true });
    expect(answer).toEqual({ queued: [], covered: [], later_off: [], later_on: ["housera"] });
    expect(await publication()).toEqual({ enabled: false, status: "disabled" });
    await finish("done");
    expect((await db.query("SELECT enabled,promoted,sync_existing,status FROM portal_publish_jobs WHERE status='queued'")).rows).toEqual([{ enabled: true, promoted: true, sync_existing: true, status: "queued" }]);
    await claim();
    await finish("done");
    expect(await active()).toEqual([]);
  });

  it("întoarcerea la debifare cât retragerea rulează: nu mai urmează nimic", async () => {
    await claim();
    await start(true);
    const answer = await start(false);
    expect(answer).toEqual({ queued: [], covered: ["housera"], later_off: [], later_on: [] });
    await finish("done");
    expect(await active()).toEqual([]);
    expect(await publication()).toEqual({ enabled: false, status: "disabled" });
  });
});

describe("BF2 — schimbări rapide și cereri simultane", () => {
  it("debifare, bifare, debifare peste un job în lucru: rezultatul final este retras", async () => {
    await start(true);
    await claim();
    await start(false);
    await start(true);
    expect((await active())[0]).toMatchObject({ status: "running", next_choice_enabled: true });
    // A treia cerere pleacă deși portalul este deja debifat: aplicația o marchează „doar dacă are job activ”.
    const answer = await start(false, { only_if_active: true });
    expect(answer.later_off).toEqual(["housera"]);
    await finish("done");
    expect(await active()).toEqual([expect.objectContaining({ status: "queued", enabled: false })]);
    await claim();
    await finish("done");
    expect(await active()).toEqual([]);
    expect(await publication()).toEqual({ enabled: false, status: "disabled" });
  });

  it("debifare, bifare, debifare peste un job în coadă: rămâne o singură retragere", async () => {
    await start(true);
    await start(false);
    await start(true);
    await start(false, { only_if_active: true });
    expect(await active()).toEqual([expect.objectContaining({ status: "queued", enabled: false })]);
    expect(await publication()).toEqual({ enabled: false, status: "disabled" });
  });

  it("un portal deja debifat, fără job activ, nu primește niciun job", async () => {
    await db.exec("UPDATE portal_publications SET enabled=false, status='disabled' WHERE portal_key='housera'");
    expect(await start(false, { only_if_active: true })).toEqual({ queued: [], covered: [], later_off: [], later_on: [] });
    expect(await jobs()).toEqual([]);
  });

  it("două cereri de retragere, de la doi agenți, peste același job în lucru: o singură retragere", async () => {
    await start(true);
    await claim();
    const [a, b] = await Promise.all([start(false), start(false, {}, "housera", OTHER)]);
    expect([...a.later_off, ...b.later_off]).toEqual(["housera", "housera"]);
    await finish("done");
    expect(await active()).toHaveLength(1);
    expect((await active())[0]).toMatchObject({ enabled: false });
  });

  it("două cereri de publicare simultane: un singur job", async () => {
    await db.exec("UPDATE portal_publications SET enabled=false WHERE portal_key='housera'");
    await Promise.all([start(true), start(true)]);
    expect(await jobs()).toHaveLength(1);
  });

  it("publicarea repetată peste un job de publicare în lucru rămâne o retrimitere după el, ca înainte", async () => {
    await start(true);
    await claim();
    expect(await start(true)).toEqual({ queued: [], covered: ["housera"], later_off: [], later_on: [] });
    expect((await db.query("SELECT contact_update_requested_by FROM portal_publish_jobs")).rows).toEqual([{ contact_update_requested_by: AGENT }]);
    expect((await active())[0]).toMatchObject({ next_choice_enabled: null });
  });

  it("funcția veche întoarce aceleași chei acceptate", async () => {
    await start(true);
    await claim();
    const out = await db.query<{ k: string[] }>("SELECT start_portal_publish_jobs($1,$2,$3,false,true,$4,true) k", [ORG, PROP, AGENT, JSON.stringify([{ portal_key: "housera", enabled: false }])]);
    expect(out.rows[0]!.k).toEqual(["housera"]);
  });
});

describe("BF2 — mvaimobiliare rămâne pe mecanismul lui", () => {
  it("un job deja activ nu schimbă bifa și nu primește alegere mai nouă", async () => {
    await db.exec(`INSERT INTO portal_publish_jobs(organization_id,property_id,portal_key,enabled,requested_by,status) VALUES('${ORG}','${PROP}','mvaimobiliare',true,'${AGENT}','running')`);
    expect(await start(false, {}, "mvaimobiliare")).toEqual({ queued: [], covered: [], later_off: [], later_on: [] });
    expect(await publication("mvaimobiliare")).toEqual({ enabled: true, status: "synced" });
    expect(await jobs("mvaimobiliare")).toEqual([expect.objectContaining({ status: "running", enabled: true, next_choice_enabled: null })]);
  });

  it("debifarea fără job activ: enabled=false și un job de retragere cu referința păstrată", async () => {
    expect((await start(false, {}, "mvaimobiliare")).queued).toEqual(["mvaimobiliare"]);
    expect(await publication("mvaimobiliare")).toEqual({ enabled: false, status: "disabled" });
    expect((await db.query("SELECT enabled,mva_withdraw_idstr FROM portal_publish_jobs WHERE portal_key='mvaimobiliare'")).rows).toEqual([{ enabled: false, mva_withdraw_idstr: "HB-TEST-1" }]);
  });

  it("retragerea cerută prin mecanismul lui cât publicarea rulează pornește după ea, ca înainte", async () => {
    await db.exec(`INSERT INTO portal_publish_jobs(organization_id,property_id,portal_key,enabled,requested_by,status) VALUES('${ORG}','${PROP}','mvaimobiliare',true,'${AGENT}','running')`);
    await db.query("SELECT request_mva_withdrawal($1,$2,$3)", [ORG, PROP, AGENT]);
    await db.exec("UPDATE portal_publish_jobs SET status='done' WHERE status='running'");
    expect((await db.query("SELECT enabled FROM portal_publish_jobs WHERE status='queued'")).rows).toEqual([{ enabled: false }]);
  });
});

describe("BF2 — mesajul către agent și jobul preluat", () => {
  const admin = (conn: PGlite) => ({
    from(table: string) {
      const where: string[] = []; const args: unknown[] = []; let cols = "*";
      const q = {
        select(c: string) { cols = c; return q; },
        eq(col: string, value: unknown) { args.push(value); where.push(`${col}=$${args.length}`); return q; },
        then(resolve: (v: { data: unknown[]; error: null }) => unknown, reject?: (e: unknown) => unknown) {
          return conn.query(`SELECT ${cols} FROM ${table} WHERE ${where.join(" AND ")}`, args).then((r) => resolve({ data: r.rows, error: null }), reject);
        },
      };
      return q;
    },
    rpc: async (name: string, a: Record<string, unknown>) => {
      const r = await conn.query<{ a: unknown }>(`SELECT ${name}($1,$2,$3,$4,$5,$6,$7) a`, [a["_org"], a["_property"], a["_actor"], a["_superadmin"], a["_sync_existing"], JSON.stringify(a["_jobs"]), a["_deselect_now"]]);
      return { data: r.rows[0]!.a, error: null };
    },
  });
  const publish = (enabled: boolean) => enqueuePublishJobsForOrg({ organizationId: ORG, superadmin: true, actorId: AGENT, loadAdmin: async () => admin(db),
    activatedPortalIds: async () => new Set<string>(), data: { propertyId: PROP, syncExisting: true, selections: [{ portalId: "housera", enabled }] } });

  it("retragerea peste o publicare în lucru: acceptată, cu textul nou, nu „se sincronizează deja”", async () => {
    await publish(true);
    await claim();
    const out = await publish(false);
    expect(out.results).toEqual([{ portalId: "housera", portalName: "Housera.ro", queued: true, message: "Housera.ro: se retrage imediat ce se termină publicarea în curs." }]);
    expect(await publication()).toEqual({ enabled: false, status: "disabled" });
  });

  it("debifare, bifare, debifare prin aplicație: a treia cerere ajunge la coadă și rezultatul este retras", async () => {
    await publish(true);
    await claim();
    await publish(false);
    expect((await publish(true)).results).toEqual([expect.objectContaining({ queued: true, message: null })]);
    expect((await publish(false)).results).toEqual([expect.objectContaining({ queued: true, message: laterChoiceMessage("Housera.ro", false) })]);
    await finish("done");
    expect(await active()).toEqual([expect.objectContaining({ enabled: false })]);
  });

  it("un portal deja debifat și fără job activ nu produce niciun rezultat", async () => {
    await db.exec("UPDATE portal_publications SET enabled=false, status='disabled' WHERE portal_key='housera'");
    expect((await publish(false)).results).toEqual([]);
    expect(await jobs()).toEqual([]);
  });

  it("publicarea peste o retragere în lucru: acceptată, cu textul ei", async () => {
    await publish(false);
    await claim();
    expect((await publish(true)).results).toEqual([expect.objectContaining({ queued: true, message: "Housera.ro: se publică imediat ce se termină retragerea în curs." })]);
  });

  it("lucrătorul nu mai apelează portalul pentru un job contrazis de o alegere mai nouă", () => {
    expect(supersededByNewerChoice({ enabled: true, portal_key: "housera" }, { next_choice_enabled: false })).toBe(true);
    expect(supersededByNewerChoice({ enabled: false, portal_key: "housera" }, { next_choice_enabled: true })).toBe(true);
    expect(supersededByNewerChoice({ enabled: true, portal_key: "housera" }, { next_choice_enabled: true })).toBe(false);
    expect(supersededByNewerChoice({ enabled: true, portal_key: "housera" }, { next_choice_enabled: null })).toBe(false);
    expect(supersededByNewerChoice({ enabled: true, portal_key: "housera" }, {})).toBe(false);
    expect(supersededByNewerChoice({ enabled: true, portal_key: "mvaimobiliare" }, { next_choice_enabled: false })).toBe(false);
  });
});
