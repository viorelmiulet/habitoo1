// PF1 — sarcinile din fundal aleg aceleași lucrări ca înainte, dar fără să citească tot istoricul. Date inventate.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const ORG = "00000000-0000-4000-8000-000000000001";
const OTHER_ORG = "00000000-0000-4000-8000-000000000009";
const ACTOR = "00000000-0000-4000-8000-000000000002";
const uuid = (group: number, n: number) => `${String(group).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const property = (n: number) => uuid(1, n);
const job = (n: number) => uuid(2, n);
const LIMIT = "Oferta are 45 imagini publicabile, iar La Cheie acceptă maximum 30.";
const MIGRATION = "drizzle/migrations/0498_pf1_background_indexes.sql";

async function database(pf1: boolean) {
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE properties(id uuid PRIMARY KEY, organization_id uuid NOT NULL, status text DEFAULT 'active', publish_status text DEFAULT 'published', deleted_at timestamptz);
    CREATE TABLE portal_publications(organization_id uuid, property_id uuid, portal_key text, enabled boolean);
    CREATE TABLE portal_operation_logs(organization_id uuid, property_id uuid, portal text, actor_id uuid, operation text, success boolean, error_code text, error_message text);
    CREATE TABLE portal_publish_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, property_id uuid NOT NULL, portal_key text NOT NULL,
      enabled boolean NOT NULL DEFAULT true, promoted boolean, sync_existing boolean, requested_by uuid, superadmin boolean DEFAULT false, operation text DEFAULT 'apply',
      status text NOT NULL DEFAULT 'queued', created_at timestamptz NOT NULL DEFAULT now(), next_attempt_at timestamptz DEFAULT now(), cancelled_at timestamptz,
      result_message text, result_ok boolean, result_action text, finished_at timestamptz, locked_at timestamptz, claim_token uuid, attempts integer NOT NULL DEFAULT 0,
      contact_update_requested_by uuid, followup_at timestamptz);
    CREATE UNIQUE INDEX portal_publish_jobs_one_active ON portal_publish_jobs(property_id, portal_key) WHERE status IN ('queued','running');
    CREATE INDEX portal_publish_jobs_pending ON portal_publish_jobs(status, next_attempt_at);
    CREATE INDEX portal_publish_jobs_property ON portal_publish_jobs(property_id, created_at DESC);
    CREATE TABLE portal_publish_fairness(portal_key text PRIMARY KEY, last_claimed_at timestamptz NOT NULL DEFAULT '2000-01-01');
    CREATE TABLE portal_relay_health(id boolean PRIMARY KEY, paused_until timestamptz);
    CREATE TABLE platform_settings(key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid);
    CREATE TABLE arms(n integer);
    CREATE TABLE contact_calls(property_id uuid, portal_key text, requested_by uuid);
    CREATE FUNCTION portal_publish_arm() RETURNS void LANGUAGE plpgsql AS $$ BEGIN INSERT INTO arms VALUES(1); END $$;
    CREATE FUNCTION enqueue_portal_contact_update(_org uuid, _property uuid, _portal text, _by uuid, _superadmin boolean, _at timestamptz) RETURNS void
      LANGUAGE plpgsql AS $$ BEGIN INSERT INTO contact_calls VALUES(_property, _portal, _by); END $$;
  `);
  // Funcțiile de dinainte de PF1, exact cum sunt în migrările lor.
  await db.exec(readFileSync("drizzle/migrations/0324_lacheie_image_limit_recovery.sql", "utf8"));
  await db.exec(readFileSync("drizzle/migrations/0338_portal_publish_claim_three_silent_stops.sql", "utf8"));
  if (pf1) await db.exec(readFileSync(MIGRATION, "utf8"));
  return db;
}

type JobSeed = { id: string; org?: string; property: number; portal: string; status: string; minutesAgo: number; enabled?: boolean; cancelled?: boolean; message?: string | null;
  attempts?: number; lockedMinutesAgo?: number | null; nextInMinutes?: number; contact?: boolean };
async function addJobs(db: PGlite, jobs: JobSeed[]) {
  for (const j of jobs) {
    await db.query(
      `INSERT INTO portal_publish_jobs(id, organization_id, property_id, portal_key, status, enabled, sync_existing, requested_by, created_at, next_attempt_at, cancelled_at,
         result_message, attempts, locked_at, claim_token, contact_update_requested_by)
       VALUES($1,$2,$3,$4,$5,$6,true,$7, timestamptz '2026-06-01 10:00+00' - make_interval(mins => $8::int), timestamptz '2026-06-01 10:00+00' + make_interval(mins => $9::int),
         CASE WHEN $10 THEN timestamptz '2026-06-01 11:00+00' END, $11, $12, CASE WHEN $13::int IS NULL THEN NULL ELSE now() - make_interval(mins => $13::int) END,
         CASE WHEN $13::int IS NULL THEN NULL ELSE gen_random_uuid() END, CASE WHEN $14 THEN $7::uuid END)`,
      [j.id, j.org ?? ORG, property(j.property), j.portal, j.status, j.enabled ?? true, ACTOR, j.minutesAgo, j.nextInMinutes ?? 0, j.cancelled ?? false,
        j.message ?? null, j.attempts ?? 0, j.lockedMinutesAgo ?? null, j.contact ?? false],
    );
  }
}
const limitLog = (db: PGlite, n: number, code = "VALIDATION_ERROR") =>
  db.query("INSERT INTO portal_operation_logs(organization_id, property_id, portal, success, error_code, error_message) VALUES($1,$2,'lacheie',false,$3,$4)", [ORG, property(n), code, LIMIT]);

/** Aceleași rânduri în orice bază: istoric mare, cazurile La Cheie de la margine și o coadă de publicare amestecată. */
async function seed(db: PGlite) {
  await db.exec(`
    INSERT INTO properties(id, organization_id) SELECT ('00000001-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, '${ORG}' FROM generate_series(1, 400) n;
    INSERT INTO portal_publish_jobs(id, organization_id, property_id, portal_key, status, created_at, result_message)
      SELECT ('00000003-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, '${ORG}', ('00000001-0000-4000-8000-' || lpad((100 + n % 300)::text, 12, '0'))::uuid,
        (ARRAY['storia','imobiliare_ro','vdi','lacheie','homezz'])[1 + n % 5], CASE WHEN n % 7 = 0 AND n % 5 <> 3 THEN 'error' ELSE 'done' END,
        timestamptz '2026-01-01' + make_interval(mins => n), CASE WHEN n % 7 = 0 AND n % 5 <> 3 THEN 'Portalul a refuzat anunțul.' END
      FROM generate_series(1, 4000) n;
    INSERT INTO portal_relay_health VALUES (true, NULL);
  `);
  await addJobs(db, [
    // 1: ultima lucrare este eroarea de limită → se reia.
    { id: job(11), property: 1, portal: "lacheie", status: "done", minutesAgo: 500 }, { id: job(12), property: 1, portal: "lacheie", status: "error", minutesAgo: 400, message: LIMIT },
    // 2: după eroare a mai rulat o lucrare → nu se reia.
    { id: job(21), property: 2, portal: "lacheie", status: "error", minutesAgo: 400, message: LIMIT }, { id: job(22), property: 2, portal: "lacheie", status: "done", minutesAgo: 300 },
    // 3: două erori create în aceeași clipă → contează numai cea cu identificatorul mai mare.
    { id: job(31), property: 3, portal: "lacheie", status: "error", minutesAgo: 400, message: LIMIT }, { id: job(32), property: 3, portal: "lacheie", status: "error", minutesAgo: 400, message: LIMIT },
    // 4: ultima este anulată, cea dinainte nu → nu se reia.
    { id: job(41), property: 4, portal: "lacheie", status: "error", minutesAgo: 400, message: LIMIT }, { id: job(42), property: 4, portal: "lacheie", status: "error", minutesAgo: 300, message: LIMIT, cancelled: true },
    // 5: ultima este o retragere (enabled = false) → nu se reia.
    { id: job(51), property: 5, portal: "lacheie", status: "error", minutesAgo: 400, message: LIMIT }, { id: job(52), property: 5, portal: "lacheie", status: "error", minutesAgo: 300, message: LIMIT, enabled: false },
    // 6–9: anunț vândut, portal debifat, alt cod în jurnal, alt mesaj.
    { id: job(61), property: 6, portal: "lacheie", status: "error", minutesAgo: 400, message: LIMIT }, { id: job(71), property: 7, portal: "lacheie", status: "error", minutesAgo: 400, message: LIMIT },
    { id: job(81), property: 8, portal: "lacheie", status: "error", minutesAgo: 400, message: LIMIT }, { id: job(91), property: 9, portal: "lacheie", status: "error", minutesAgo: 400, message: "La Cheie nu a răspuns." },
    // 10: o lucrare mai nouă pe ALT portal nu contează → se reia.
    { id: job(101), property: 10, portal: "lacheie", status: "error", minutesAgo: 400, message: LIMIT }, { id: job(102), property: 10, portal: "homezz", status: "done", minutesAgo: 100 },
    // 11: o lucrare mai nouă a ALTEI agenții pe același identificator nu contează → se reia.
    { id: job(111), property: 11, portal: "lacheie", status: "error", minutesAgo: 400, message: LIMIT }, { id: job(112), org: OTHER_ORG, property: 11, portal: "lacheie", status: "done", minutesAgo: 100 },
    // 12: există deja o lucrare în coadă, creată mai devreme → nu se dublează.
    { id: job(121), property: 12, portal: "lacheie", status: "queued", minutesAgo: 900, nextInMinutes: 100000 }, { id: job(122), property: 12, portal: "lacheie", status: "error", minutesAgo: 400, message: LIMIT },
    // Coada de publicare: în așteptare pe mai multe portaluri, una programată în viitor, una anulată.
    { id: job(201), property: 20, portal: "storia", status: "queued", minutesAgo: 50 }, { id: job(202), property: 21, portal: "storia", status: "queued", minutesAgo: 40 },
    { id: job(203), property: 22, portal: "storia", status: "queued", minutesAgo: 30 }, { id: job(204), property: 23, portal: "vdi", status: "queued", minutesAgo: 45 },
    { id: job(205), property: 24, portal: "vdi", status: "queued", minutesAgo: 35 }, { id: job(206), property: 25, portal: "imobiliare_ro", status: "queued", minutesAgo: 60 },
    { id: job(207), property: 26, portal: "imobiliare_ro", status: "queued", minutesAgo: 20, nextInMinutes: 10_000_000 }, { id: job(208), property: 27, portal: "homezz", status: "queued", minutesAgo: 10, cancelled: true },
    // Lucrări oprite: a treia oprire închide lucrarea, prima o repune în coadă, cea proaspătă rămâne.
    { id: job(301), property: 30, portal: "homezz", status: "running", minutesAgo: 70, attempts: 3, lockedMinutesAgo: 30 },
    { id: job(302), property: 31, portal: "homezz", status: "running", minutesAgo: 65, attempts: 1, lockedMinutesAgo: 30 },
    { id: job(303), property: 32, portal: "vdi", status: "running", minutesAgo: 5, attempts: 1, lockedMinutesAgo: 0 },
    // Actualizări de contact rămase pe lucrări încheiate: două se trimit, cea anulată nu.
    { id: job(401), property: 40, portal: "storia", status: "done", minutesAgo: 200, contact: true }, { id: job(402), property: 41, portal: "vdi", status: "error", minutesAgo: 190, contact: true },
    { id: job(403), property: 42, portal: "storia", status: "done", minutesAgo: 180, contact: true, cancelled: true },
  ]);
  for (const n of [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12]) await limitLog(db, n);
  await limitLog(db, 8, "HTTP_ERROR");
  await db.query("UPDATE properties SET status = 'sold' WHERE id = $1", [property(6)]);
  await db.query("INSERT INTO portal_publications VALUES($1,$2,'lacheie',false)", [ORG, property(7)]);
  await db.exec("ANALYZE");
}

type Row = Record<string, unknown>;
const state = async (db: PGlite) => ({
  jobs: (await db.query<Row>(`SELECT organization_id, property_id, portal_key, status, enabled, operation, attempts, cancelled_at IS NULL AS live, next_attempt_at = 'infinity' AS deferred,
      lacheie_image_limit_retry_of AS retry_of, contact_update_requested_by IS NOT NULL AS contact, result_message, result_action, claim_token IS NOT NULL AS claimed
    FROM portal_publish_jobs WHERE id::text NOT LIKE '00000003-%' ORDER BY property_id, portal_key, organization_id, status, lacheie_image_limit_retry_of NULLS FIRST, created_at`)).rows,
  history: (await db.query<Row>("SELECT status, count(*)::int n FROM portal_publish_jobs WHERE id::text LIKE '00000003-%' GROUP BY status ORDER BY status")).rows,
  contacts: (await db.query<Row>("SELECT * FROM contact_calls ORDER BY property_id")).rows,
  logs: (await db.query<Row>("SELECT property_id, portal, operation, error_code FROM portal_operation_logs WHERE error_code = 'TIMEOUT' ORDER BY property_id")).rows,
  arms: (await db.query<Row>("SELECT count(*)::int n FROM arms")).rows,
});
const requeue = async (db: PGlite, defer: boolean) => (await db.query<{ n: number }>("SELECT requeue_lacheie_image_limit_jobs($1) n", [defer])).rows[0]!.n;
const claim = async (db: PGlite, limit: number, exclude: string[] | null) =>
  (await db.query<{ property_id: string; portal_key: string; attempts: number }>("SELECT property_id, portal_key, attempts FROM claim_portal_publish_jobs($1, 60, $2)", [limit, exclude])).rows;

/** Aceeași succesiune de apeluri pe orice bază; fiecare pas își păstrează rezultatul și starea de după. */
async function scenario(db: PGlite) {
  const steps: unknown[] = [];
  steps.push(["amânat", await requeue(db, true), await state(db)]);
  steps.push(["amânat din nou", await requeue(db, true)]);
  steps.push(["eliberat", await requeue(db, false), await state(db)]);
  // Reluările apar în aceeași clipă, cu identificatori la întâmplare: le dăm aici o ordine fixă, ca preluarea să poată fi comparată.
  await db.exec(`UPDATE portal_publish_jobs j SET created_at = timestamptz '2026-06-02' + make_interval(secs => o.n::int), next_attempt_at = timestamptz '2026-06-02'
    FROM (SELECT id, row_number() OVER (ORDER BY lacheie_image_limit_retry_of) n FROM portal_publish_jobs WHERE lacheie_image_limit_retry_of IS NOT NULL) o WHERE o.id = j.id`);
  steps.push(["nimic nou", await requeue(db, false)]);
  steps.push(["preluare 3", await claim(db, 3, null), await state(db)]);
  steps.push(["preluare fără storia", await claim(db, 5, ["storia"]), await state(db)]);
  steps.push(["preluare restul", await claim(db, 50, null), await state(db)]);
  steps.push(["coadă goală", await claim(db, 50, null)]);
  return steps;
}

let before: PGlite, after: PGlite;
beforeAll(async () => { [before, after] = await Promise.all([database(false), database(true)]); await seed(before); await seed(after); }, 120_000);
afterAll(async () => { await before?.close(); await after?.close(); });

describe("PF1 — aceleași lucrări alese înainte și după", () => {
  it("reluarea La Cheie și preluarea din coadă dau același rezultat, pas cu pas", async () => {
    const [old, current] = [await scenario(before), await scenario(after)];
    expect(current).toEqual(old);
    // Rezultatul nu este gol: patru anunțuri reluate o singură dată, două actualizări de contact, o lucrare închisă.
    const [, deferred, first] = old[0] as [string, number, Awaited<ReturnType<typeof state>>];
    expect(deferred).toBe(4);
    expect(first.jobs.filter((j) => j["retry_of"]).map((j) => j["retry_of"]).sort()).toEqual([job(12), job(32), job(101), job(111)].sort());
    expect((old[2] as [string, number])[1]).toBe(4);
    expect((old[1] as [string, number])[1]).toBe(0);
    expect((old[3] as [string, number])[1]).toBe(0);
    const last = (old[6] as [string, unknown[], Awaited<ReturnType<typeof state>>])[2];
    expect(last.contacts.map((c) => c["property_id"])).toEqual([property(40), property(41)]);
    expect(last.logs.map((l) => l["property_id"])).toEqual([property(30)]);
    expect((old[4] as [string, unknown[]])[1]).toHaveLength(3);
    expect(((old[5] as [string, { portal_key: string }[]])[1]).every((row) => row.portal_key !== "storia")).toBe(true);
    expect(old[7]).toEqual(["coadă goală", []]);
  });

  it("istorice amestecate la întâmplare: aceleași anunțuri reluate de regula veche și de cea nouă", async () => {
    const [a, b] = await Promise.all([database(false), database(true)]);
    try {
      let seedValue = 20270101;
      const random = () => (seedValue = (seedValue * 1103515245 + 12345) % 2147483648) / 2147483648;
      const pick = <T,>(values: T[]) => values[Math.floor(random() * values.length)]!;
      const jobs: JobSeed[] = [];
      let next = 1000;
      for (let p = 500; p < 760; p++) {
        const count = 1 + Math.floor(random() * 5);
        for (let i = 0; i < count; i++) jobs.push({
          id: job(next++), org: random() < 0.08 ? OTHER_ORG : ORG, property: p, portal: random() < 0.85 ? "lacheie" : "storia",
          status: pick(["error", "error", "error", "done"]), minutesAgo: 100 + Math.floor(random() * 6) * 10, enabled: random() > 0.15, cancelled: random() < 0.12,
          message: random() < 0.75 ? LIMIT : "La Cheie nu a răspuns.",
        });
      }
      for (const db of [a, b]) {
        await db.exec(`INSERT INTO properties(id, organization_id, status, deleted_at) SELECT ('00000001-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, '${ORG}',
          CASE WHEN n % 11 = 0 THEN 'sold' ELSE 'active' END, CASE WHEN n % 13 = 0 THEN now() END FROM generate_series(500, 759) n`);
        await addJobs(db, jobs);
        await db.exec(`INSERT INTO portal_operation_logs(organization_id, property_id, portal, success, error_code, error_message)
          SELECT '${ORG}', id, 'lacheie', false, CASE WHEN right(id::text, 1) = '7' THEN 'HTTP_ERROR' ELSE 'VALIDATION_ERROR' END, '${LIMIT}' FROM properties;
          INSERT INTO portal_publications SELECT '${ORG}', id, 'lacheie', false FROM properties WHERE right(id::text, 2) = '33'; ANALYZE;`);
      }
      const retried = async (db: PGlite) => [await requeue(db, true), (await db.query<{ r: string }>("SELECT lacheie_image_limit_retry_of r FROM portal_publish_jobs WHERE lacheie_image_limit_retry_of IS NOT NULL ORDER BY 1")).rows.map((row) => row.r)] as const;
      const [old, current] = [await retried(a), await retried(b)];
      expect(current).toEqual(old);
      expect(old[0]).toBeGreaterThan(20);
      expect(old[0]).toBeLessThan(200);
    } finally { await a.close(); await b.close(); }
  }, 120_000);
});

describe("PF1 — planul de execuție folosește indecșii noi", () => {
  const plan = async (db: PGlite, sql: string) => (await db.query<{ "QUERY PLAN": string }>(`EXPLAIN ${sql}`)).rows.map((row) => row["QUERY PLAN"]).join("\n");
  const PENDING = "SELECT * FROM public.portal_publish_jobs WHERE status IN ('done','error') AND cancelled_at IS NULL AND contact_update_requested_by IS NOT NULL FOR UPDATE SKIP LOCKED";
  const CANDIDATES = `SELECT c.* FROM public.portal_publish_jobs c WHERE c.portal_key = 'lacheie' AND c.status = 'error' AND c.enabled AND c.cancelled_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.portal_publish_jobs newer WHERE newer.portal_key = 'lacheie' AND newer.organization_id = c.organization_id
      AND newer.property_id = c.property_id AND (newer.created_at, newer.id) > (c.created_at, c.id))`;
  it("interogările din migrare sunt chiar cele verificate aici", () => {
    const sql = readFileSync(MIGRATION, "utf8").replace(/\s+/g, " ");
    expect(sql).toContain(CANDIDATES.replace(/\s+/g, " ").replace("SELECT c.* FROM", "SELECT c.* FROM"));
    expect(readFileSync("drizzle/migrations/0338_portal_publish_claim_three_silent_stops.sql", "utf8")).toContain(PENDING);
    expect(sql).toContain("CREATE INDEX IF NOT EXISTS portal_publish_jobs_contact_update_pending ON public.portal_publish_jobs (id) WHERE contact_update_requested_by IS NOT NULL;");
    expect(sql).toContain("CREATE INDEX IF NOT EXISTS portal_publish_jobs_lacheie_image_limit ON public.portal_publish_jobs (organization_id, property_id) WHERE portal_key = 'lacheie' AND status = 'error' AND enabled AND cancelled_at IS NULL;");
    // Nimic altceva: nicio lucrare atinsă, nicio sarcină programată oprită sau schimbată.
    expect(sql).not.toMatch(/\b(DELETE FROM|TRUNCATE|DROP |cron\.(un)?schedule|cron\.alter_job)\b/i);
    expect(sql.match(/UPDATE public\.portal_publish_jobs/g)).toHaveLength(1);
  });
  it("înainte: toată tabela; după: indexul", async () => {
    expect(await plan(before, PENDING)).toContain("Seq Scan on portal_publish_jobs");
    const pending = await plan(after, PENDING);
    expect(pending).toContain("portal_publish_jobs_contact_update_pending");
    expect(pending).not.toContain("Seq Scan");
    const candidates = await plan(after, CANDIDATES);
    // Lucrările eșuate se citesc prin indexul nou; căutarea uneia mai noi depinde de mărimea tabelei (aici e mică),
    // iar pe o tabelă mare merge pe indexul existent al anunțului.
    expect(candidates).toContain("portal_publish_jobs_lacheie_image_limit");
    expect(candidates).not.toContain("Seq Scan on portal_publish_jobs c");
    await after.exec("SET enable_seqscan = off; SET enable_hashjoin = off; SET enable_mergejoin = off");
    try {
      const large = await plan(after, CANDIDATES);
      expect(large).toContain("portal_publish_jobs_lacheie_image_limit");
      expect(large).toContain("portal_publish_jobs_property");
      expect(large).not.toContain("Seq Scan");
    } finally { await after.exec("RESET enable_seqscan; RESET enable_hashjoin; RESET enable_mergejoin"); }
  });
});

describe("PF1 — reluarea La Cheie cel mult o dată la 5 minute", () => {
  const due = async (seconds = 300) => (await after.query<{ d: boolean }>("SELECT lacheie_image_limit_recovery_due($1) d", [seconds])).rows[0]!.d;
  it("prima cerere trece, următoarele nu, până trec cele 5 minute", async () => {
    expect(await due()).toBe(true);
    expect(await due()).toBe(false);
    expect(await due()).toBe(false);
    await after.exec("UPDATE platform_settings SET updated_at = now() - interval '4 minutes 59 seconds' WHERE key = 'lacheie_image_limit_recovery'");
    expect(await due()).toBe(false);
    await after.exec("UPDATE platform_settings SET updated_at = now() - interval '5 minutes' WHERE key = 'lacheie_image_limit_recovery'");
    expect(await due()).toBe(true);
    expect(await due()).toBe(false);
    expect((await after.query("SELECT key FROM platform_settings")).rows).toEqual([{ key: "lacheie_image_limit_recovery" }]);
  });
  it("numai serverul o poate chema, ca și reluarea", async () => {
    try {
      await after.exec("SET ROLE authenticated");
      await expect(after.query("SELECT lacheie_image_limit_recovery_due(300)")).rejects.toThrow(/permission denied/);
      await expect(after.query("SELECT requeue_lacheie_image_limit_jobs(true)")).rejects.toThrow(/permission denied/);
    } finally { await after.exec("RESET ROLE"); }
  });
});
