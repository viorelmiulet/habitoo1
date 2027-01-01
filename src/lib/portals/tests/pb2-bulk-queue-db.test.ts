// PB2 — coada de publicare și retragere în grup, rulată pe migrarea reală într-o bază de test (PGlite):
// rând împărțit între agenții, fără dubluri, cerere opusă, anunț deja retras, feed în lot, eroare de portal,
// reluare după întrerupere și progres. Date inventate; niciun apel către vreun portal.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { planBulkSelection } from "@/lib/portals/bulk";
import { BULK_PROGRESS_WAITING, buildBulkActivity, bulkPortalLine, bulkProgressLine, bulkProgressTitle, bulkReasonLine } from "@/lib/portals/bulk-progress";
import {
  BULK_ALREADY_PUBLISHED, BULK_ALREADY_WITHDRAWN, BULK_NO_RESULT, BULK_PORTAL_PARALLEL,
  createBulkGate, runPortalBulkFeedPass, runPortalBulkTick, type BulkProcessDeps,
} from "@/lib/portals/bulk.server";

const ORG_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", ORG_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER_A = "a1111111-1111-4111-8111-111111111111", USER_B = "b1111111-1111-4111-8111-111111111111";
const FEED = "portal-feed", PUSH = "portal-push";
let pg: PGlite;

const all = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await pg.query<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await all<T>(sql, params))[0] as T;
const uuid = (org: "a" | "b", n: number) => `${org === "a" ? "a" : "b"}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** Clientul minim peste baza de test: exact apelurile pe care le face lucrătorul. */
const JSON_ARGS = new Set(["_accepted", "_skipped", "_portals"]);
const SCALAR = new Set(["start_portal_bulk_job", "portal_bulk_withdraw_feed", "portal_bulk_activity"]);
const admin = {
  rpc: async (name: string, params: Record<string, unknown> = {}) => {
    const keys = Object.keys(params);
    const args = keys.map((key, index) => `${key} => $${index + 1}${JSON_ARGS.has(key) ? "::jsonb" : ""}`).join(", ");
    const values = keys.map((key) => (JSON_ARGS.has(key) ? JSON.stringify(params[key]) : params[key]));
    try {
      if (SCALAR.has(name)) return { data: (await one<{ r: unknown }>(`SELECT public.${name}(${args}) AS r`, values)).r, error: null };
      return { data: await all(`SELECT * FROM public.${name}(${args})`, values), error: null };
    } catch (error) { return { data: null, error: { message: String(error) } }; }
  },
  from: (table: string) => {
    const filters: [string, unknown][] = [];
    let patch: Record<string, unknown> | null = null;
    let columns = "*";
    const query = {
      select: (value: string) => (columns = value, query),
      update: (value: Record<string, unknown>) => (patch = value, query),
      eq: (key: string, value: unknown) => (filters.push([key, value]), query),
      then: (resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) => {
        const run = async () => {
          const set = Object.keys(patch ?? {});
          const where = filters.map(([key], index) => `${key} = $${set.length + index + 1}`).join(" AND ");
          const values = [...set.map((key) => (patch as Record<string, unknown>)[key]), ...filters.map(([, value]) => value)];
          const sql = patch
            ? `UPDATE ${table} SET ${set.map((key, index) => `${key} = $${index + 1}`).join(", ")} WHERE ${where} RETURNING *`
            : `SELECT ${columns} FROM ${table} WHERE ${where}`;
          return { data: await all(sql, values), error: null };
        };
        return run().then(resolve, reject);
      },
    };
    return query;
  },
};

const properties = async (org: string, letter: "a" | "b", count: number, from = 1) => {
  const ids = Array.from({ length: count }, (_, index) => uuid(letter, from + index));
  await pg.query(`INSERT INTO properties(id, organization_id) SELECT unnest($1::uuid[]), $2 ON CONFLICT DO NOTHING`, [ids, org]);
  return ids;
};
const tick = async (ids: string[], org: string, portal: string, enabled = true) => {
  await pg.query(`INSERT INTO portal_publications(organization_id, property_id, portal_key, enabled, status)
    SELECT $2, unnest($1::uuid[]), $3, $4, CASE WHEN $4 THEN 'published' ELSE 'disabled' END
    ON CONFLICT (organization_id, property_id, portal_key) DO UPDATE SET enabled = EXCLUDED.enabled, status = EXCLUDED.status`, [ids, org, portal, enabled]);
};
const start = async (org: string, user: string, ids: string[], portal: string, enabled: boolean) =>
  (await admin.rpc("start_portal_bulk_job", { _org: org, _requested_by: user, _accepted: ids.map((id) => ({ property_id: id, portal_key: portal, enabled, promoted: null })), _skipped: [] })).data as
    { job_id: string; queued: number; linked: number; linked_jobs: string[]; replaced: number };
const statuses = async (where = "true") => Object.fromEntries((await all<{ status: string; n: number }>(`SELECT status, count(*)::int AS n FROM portal_bulk_items WHERE ${where} GROUP BY status`)).map((row) => [row.status, row.n]));
const okApply = (): BulkProcessDeps["apply"] => vi.fn<BulkProcessDeps["apply"]>(async (input) => input.selections.map((selection) => ({ portalId: selection.portalId, ok: true, message: "Retras." })));
const deps = (apply: BulkProcessDeps["apply"]): BulkProcessDeps => ({
  apply, isExternal: (portalId) => portalId !== FEED, feedPortals: () => ({ [FEED]: "Portal Feed" }), pause: async () => {},
});

beforeAll(async () => {
  pg = new PGlite();
  // Structura existentă, redusă la ce atinge coada; funcțiile vechi sunt cele din producție.
  await pg.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE properties(id uuid PRIMARY KEY, organization_id uuid NOT NULL);
    CREATE TABLE portal_connections(organization_id uuid NOT NULL, portal text NOT NULL, activated boolean NOT NULL DEFAULT false, UNIQUE(organization_id, portal));
    CREATE TABLE portal_publications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, property_id uuid NOT NULL, portal_key text NOT NULL,
      enabled boolean NOT NULL DEFAULT false, status text, last_error text, withdrawn_at timestamptz, promoted boolean NOT NULL DEFAULT false, updated_by uuid,
      UNIQUE(organization_id, property_id, portal_key));
    CREATE TABLE portal_listings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, property_id uuid NOT NULL, portal text NOT NULL, status text, last_error text, external_id text);
    CREATE TABLE audit_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, actor_id uuid, action text, entity text, entity_id uuid, old_values jsonb, new_values jsonb, created_by uuid);
    CREATE TABLE portal_operation_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, portal text NOT NULL, operation text NOT NULL, success boolean NOT NULL, property_id uuid, actor_id uuid);
    CREATE TABLE portal_bulk_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, requested_by uuid, status text NOT NULL DEFAULT 'queued',
      total integer NOT NULL DEFAULT 0, done integer NOT NULL DEFAULT 0, failed integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), started_at timestamptz, finished_at timestamptz);
    CREATE TABLE portal_bulk_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), job_id uuid NOT NULL REFERENCES portal_bulk_jobs(id), property_id uuid NOT NULL, portal_key text NOT NULL,
      enabled boolean NOT NULL, promoted boolean, status text NOT NULL DEFAULT 'queued', message text, attempts integer NOT NULL DEFAULT 0, max_attempts integer NOT NULL DEFAULT 3,
      locked_until timestamptz, next_attempt_at timestamptz, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), finished_at timestamptz, UNIQUE(job_id, property_id, portal_key));
    CREATE FUNCTION public.close_stale_portal_bulk_jobs(_org uuid DEFAULT NULL) RETURNS integer LANGUAGE sql AS $$ SELECT 0 $$;
    CREATE FUNCTION public.portal_bulk_arm() RETURNS void LANGUAGE sql AS $$ SELECT $$;
    CREATE FUNCTION public.claim_portal_bulk_property(_job_id uuid, _property_id uuid, _ttl_seconds integer) RETURNS SETOF portal_bulk_items LANGUAGE sql AS $$
      UPDATE public.portal_bulk_items SET locked_until = now() + make_interval(secs => greatest(_ttl_seconds, 1)), status = 'running'
       WHERE job_id = _job_id AND property_id = _property_id AND status IN ('queued','running')
         AND (locked_until IS NULL OR locked_until < now()) AND (next_attempt_at IS NULL OR next_attempt_at <= now())
      RETURNING *; $$;
    INSERT INTO portal_connections VALUES ('${ORG_A}', '${FEED}', true), ('${ORG_A}', '${PUSH}', true), ('${ORG_B}', '${FEED}', true), ('${ORG_B}', '${PUSH}', true);
  `);
  await pg.exec(readFileSync("drizzle/migrations/0504_pb2_bulk_queue.sql", "utf8"));
});
afterAll(async () => { await pg.close(); });
beforeEach(async () => {
  await pg.exec(`DELETE FROM portal_bulk_items; DELETE FROM portal_bulk_jobs; DELETE FROM portal_publications; DELETE FROM portal_listings; DELETE FROM audit_logs; DELETE FROM portal_operation_logs; DELETE FROM properties;`);
});

describe("PB2 — rândul împărțit între agenții", () => {
  it("o agenție cu 500 de elemente nu o blochează pe cea cu 50: rândul alternează și agenția mică termină prima", async () => {
    const big = await properties(ORG_A, "a", 500), small = await properties(ORG_B, "b", 50);
    await tick(big, ORG_A, PUSH); await tick(small, ORG_B, PUSH);
    await start(ORG_A, USER_A, big, PUSH, false);
    await start(ORG_B, USER_B, small, PUSH, false);
    const next = (await admin.rpc("portal_bulk_next", { _limit: 20 })).data as { organization_id: string }[];
    expect(next.map((row) => row.organization_id)).toEqual(Array.from({ length: 20 }, (_, index) => (index % 2 === 0 ? ORG_A : ORG_B)));

    const apply = okApply();
    await runPortalBulkTick(admin as never, deps(apply), { maxProperties: 100, budgetMs: 60_000 });
    expect(apply).toHaveBeenCalledTimes(100);
    const perOrg = Object.fromEntries((await all<{ organization_id: string; n: number }>(
      `SELECT j.organization_id, count(*)::int AS n FROM portal_bulk_items i JOIN portal_bulk_jobs j ON j.id = i.job_id WHERE i.status = 'ok' GROUP BY 1`)).map((row) => [row.organization_id, row.n]));
    expect(perOrg).toEqual({ [ORG_A]: 50, [ORG_B]: 50 });
    expect((await one<{ status: string }>(`SELECT status FROM portal_bulk_jobs WHERE organization_id = $1`, [ORG_B])).status).toBe("done");
  });

  it("un portal primește cel mult două apeluri deodată", async () => {
    const gate = createBulkGate(BULK_PORTAL_PARALLEL);
    let running = 0, peak = 0;
    await Promise.all(Array.from({ length: 12 }, () => gate("portal", async () => {
      running += 1; peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
    })));
    expect(peak).toBe(2);
  });
});

describe("PB2 — fără dubluri", () => {
  it("aceeași cerere de trei ori: un singur rând de elemente, celelalte se leagă de el", async () => {
    const ids = await properties(ORG_A, "a", 172);
    await tick(ids, ORG_A, PUSH);
    const first = await start(ORG_A, USER_A, ids, PUSH, false);
    const second = await start(ORG_A, USER_A, ids, PUSH, false);
    const third = await start(ORG_A, USER_A, ids, PUSH, false);
    expect(first).toMatchObject({ queued: 172, linked: 0 });
    expect(second).toMatchObject({ job_id: first.job_id, queued: 0, linked: 172, linked_jobs: [first.job_id] });
    expect(third).toMatchObject({ job_id: first.job_id, queued: 0, linked: 172 });
    expect(await statuses()).toEqual({ queued: 172 });
    expect((await all(`SELECT 1 FROM portal_bulk_jobs`)).length).toBe(1);
  });

  it("o cerere opusă mai nouă o înlocuiește pe cea veche, neîncepută; una începută rămâne", async () => {
    const ids = await properties(ORG_A, "a", 10);
    await tick(ids, ORG_A, PUSH);
    const withdraw = await start(ORG_A, USER_A, ids, PUSH, false);
    // Două elemente sunt deja în lucru.
    await pg.query(`UPDATE portal_bulk_items SET status = 'running', locked_until = now() + interval '2 minutes' WHERE job_id = $1 AND property_id = ANY($2::uuid[])`, [withdraw.job_id, ids.slice(0, 2)]);
    const publish = await start(ORG_A, USER_A, ids, PUSH, true);
    expect(publish).toMatchObject({ queued: 10, linked: 0, replaced: 8 });
    expect(await statuses(`job_id = '${withdraw.job_id}'`)).toEqual({ running: 2, skipped: 8 });
    expect((await one<{ message: string }>(`SELECT DISTINCT message FROM portal_bulk_items WHERE job_id = $1 AND status = 'skipped'`, [withdraw.job_id])).message).toBe("Înlocuită de o cerere mai nouă.");
    expect(await statuses(`job_id = '${publish.job_id}'`)).toEqual({ queued: 10 });
    // Cât elementele în lucru rețin anunțul, cererea nouă a aceluiași anunț nu pornește în paralel.
    const next = (await admin.rpc("portal_bulk_next", { _limit: 50 })).data as { property_id: string }[];
    expect(next.map((row) => row.property_id).sort()).toEqual(ids.slice(2).sort());
  });

  it("planul trimite perechea care are o cerere opusă în coadă, chiar dacă bifa arată deja starea cerută", () => {
    const plan = planBulkSelection({
      propertyIds: ["p1", "p2"], portals: [{ portalId: "x" }], enabled: true,
      enabledPairs: new Set(["p1|x", "p2|x"]), opposingPairs: new Set(["p1|x"]),
    });
    expect(plan.items.map((item) => item.propertyId)).toEqual(["p1"]);
    expect(plan.already).toBe(1);
  });
});

describe("PB2 — anunț deja în starea cerută", () => {
  it("fără rezultat de la aplicare: bifa recitită hotărăște între „Era deja retras.” și lipsa reală de răspuns", async () => {
    const [retras, bifat, publicat] = await properties(ORG_A, "a", 3);
    await tick([retras as string], ORG_A, PUSH, false);
    await tick([bifat as string, publicat as string], ORG_A, PUSH, true);
    await start(ORG_A, USER_A, [retras as string, bifat as string], PUSH, false);
    await start(ORG_A, USER_A, [publicat as string], PUSH, true);
    const apply: BulkProcessDeps["apply"] = vi.fn<BulkProcessDeps["apply"]>(async (input) => (input.propertyId === publicat ? [{ portalId: PUSH, ok: true, message: null, action: "none" }] : []));
    await runPortalBulkTick(admin as never, deps(apply), { maxProperties: 10, budgetMs: 60_000 });
    const rows = Object.fromEntries((await all<{ property_id: string; status: string; message: string }>(`SELECT property_id, status, message FROM portal_bulk_items`)).map((row) => [row.property_id, `${row.status}: ${row.message}`]));
    expect(rows[retras as string]).toBe(`ok: ${BULK_ALREADY_WITHDRAWN}`);
    expect(rows[bifat as string]).toBe(`failed: ${BULK_NO_RESULT}`);
    expect(rows[publicat as string]).toBe(`ok: ${BULK_ALREADY_PUBLISHED}`);
    expect(await all(`SELECT 1 FROM portal_bulk_jobs WHERE status <> 'done'`)).toEqual([]);
  });
});

describe("PB2 — portal cu feed, în lot", () => {
  it("100 de anunțuri: o singură tranzacție, fără niciun apel; bifa, jurnalul și lotul sunt la zi", async () => {
    const ids = await properties(ORG_A, "a", 100);
    await tick(ids.slice(0, 97), ORG_A, FEED, true);
    await tick(ids.slice(97), ORG_A, FEED, false);
    await pg.query(`INSERT INTO portal_listings(organization_id, property_id, portal, status, last_error) VALUES ($1, $2, $3, 'error', 'Refuzat')`, [ORG_A, ids[0], FEED]);
    const job = await start(ORG_A, USER_A, ids, FEED, false);
    const apply = okApply();
    const began = performance.now();
    const result = await runPortalBulkFeedPass(admin as never, deps(apply));
    const took = performance.now() - began;
    console.info(`PB2 durată: 100 de anunțuri retrase de pe un portal cu feed în ${Math.round(took)} ms`);
    expect(result).toEqual({ processed: 100, withdrawn: 97 });
    expect(apply).not.toHaveBeenCalled();
    expect(took).toBeLessThan(60_000);
    expect((await one<{ n: number }>(`SELECT count(*)::int AS n FROM portal_publications WHERE enabled`)).n).toBe(0);
    expect((await one<{ n: number }>(`SELECT count(*)::int AS n FROM portal_publications WHERE status = 'disabled' AND withdrawn_at IS NOT NULL AND updated_by = $1`, [USER_A])).n).toBe(97);
    expect((await one<{ n: number }>(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'portal.selection_disabled' AND actor_id = $1`, [USER_A])).n).toBe(97);
    expect((await one<{ n: number }>(`SELECT count(*)::int AS n FROM portal_operation_logs WHERE operation = 'deselect' AND success`)).n).toBe(97);
    expect(await one(`SELECT status, last_error FROM portal_listings`)).toEqual({ status: "withdrawn", last_error: null });
    expect(Object.fromEntries((await all<{ message: string; n: number }>(`SELECT message, count(*)::int AS n FROM portal_bulk_items GROUP BY 1`)).map((row) => [row.message, row.n]))).toEqual({
      "Portal Feed: oferta nu mai apare în feed și portalul o arhivează.": 97, [BULK_ALREADY_WITHDRAWN]: 3,
    });
    expect(await one(`SELECT status, done, failed FROM portal_bulk_jobs WHERE id = $1`, [job.job_id])).toEqual({ status: "done", done: 100, failed: 0 });
  });

  it("publicarea pe un portal cu feed și portalul neactivat rămân pe drumul obișnuit", async () => {
    const ids = await properties(ORG_A, "a", 2);
    await tick(ids, ORG_A, "portal-neactivat", true);
    await start(ORG_A, USER_A, ids, FEED, true);
    await start(ORG_A, USER_A, ids, "portal-neactivat", false);
    const result = await runPortalBulkFeedPass(admin as never, { feedPortals: () => ({ [FEED]: "Portal Feed", "portal-neactivat": "Neactivat" }) });
    expect(result.processed).toBe(0);
    expect(await statuses()).toEqual({ queued: 4 });
  });
});

describe("PB2 — portal cu apel extern", () => {
  it("eroarea definitivă rămâne eșec cu motivul ei, cea trecătoare se reia, o excepție nu agață lucrarea", async () => {
    const [definitiv, trecator, exceptie] = await properties(ORG_A, "a", 3);
    await tick([definitiv as string, trecator as string, exceptie as string], ORG_A, PUSH, true);
    await start(ORG_A, USER_A, [definitiv as string, trecator as string, exceptie as string], PUSH, false);
    const apply: BulkProcessDeps["apply"] = vi.fn<BulkProcessDeps["apply"]>(async (input) => {
      if (input.propertyId === exceptie) throw new Error("Proprietatea nu a fost găsită.");
      return input.propertyId === definitiv
        ? [{ portalId: PUSH, ok: false, message: "Anunțul nu poate fi retras: cont suspendat.", code: "VALIDATION_ERROR" }]
        : [{ portalId: PUSH, ok: false, message: "Portalul este indisponibil temporar.", httpStatus: 503 }];
    });
    await runPortalBulkTick(admin as never, deps(apply), { maxProperties: 10, budgetMs: 60_000 });
    const rows = Object.fromEntries((await all<{ property_id: string; status: string; message: string; attempts: number; retry: boolean }>(
      `SELECT property_id, status, message, attempts, next_attempt_at > now() AS retry FROM portal_bulk_items`)).map((row) => [row.property_id, row]));
    expect(rows[definitiv as string]).toMatchObject({ status: "failed", message: "Anunțul nu poate fi retras: cont suspendat.", attempts: 1 });
    expect(rows[trecator as string]).toMatchObject({ status: "queued", attempts: 1, retry: true });
    expect(rows[exceptie as string]).toMatchObject({ status: "failed", message: "Proprietatea nu a fost găsită." });
    expect(apply).toHaveBeenCalledTimes(3);
  });
});

describe("PB2 — reluare după întrerupere", () => {
  it("ce s-a terminat nu se repetă; elementele rămase în lucru se reiau singure după expirarea blocării", async () => {
    const ids = await properties(ORG_A, "a", 12);
    await tick(ids, ORG_A, PUSH, true);
    const job = await start(ORG_A, USER_A, ids, PUSH, false);
    const first = okApply();
    await runPortalBulkTick(admin as never, deps(first), { maxProperties: 5, budgetMs: 60_000 });
    expect(first).toHaveBeenCalledTimes(5);
    // Întrerupere: trei elemente au rămas „în lucru”, cu blocarea expirată; unul este încă blocat de alt lucrător.
    const left = (await all<{ id: string }>(`SELECT id FROM portal_bulk_items WHERE status = 'queued' ORDER BY id`)).map((row) => row.id);
    await pg.query(`UPDATE portal_bulk_items SET status = 'running', locked_until = now() - interval '1 second' WHERE id = ANY($1::uuid[])`, [left.slice(0, 3)]);
    await pg.query(`UPDATE portal_bulk_items SET status = 'running', locked_until = now() + interval '2 minutes' WHERE id = $1`, [left[3]]);
    const second = okApply();
    await runPortalBulkTick(admin as never, deps(second), { maxProperties: 50, budgetMs: 60_000 });
    expect(second).toHaveBeenCalledTimes(6);
    expect(await statuses()).toEqual({ ok: 11, running: 1 });
    expect((await one<{ n: number }>(`SELECT count(*)::int AS n FROM portal_bulk_items WHERE attempts > 1`)).n).toBe(0);
    expect(await one(`SELECT status, done FROM portal_bulk_jobs WHERE id = $1`, [job.job_id])).toEqual({ status: "running", done: 11 });
  });
});

describe("PB2 — progresul", () => {
  const activity = async (since = "2000-01-01T00:00:00Z") =>
    buildBulkActivity((await admin.rpc("portal_bulk_activity", { _org: ORG_A, _user: USER_A, _since: since })).data as never, (id) => (id === FEED ? "Portal Feed" : "Portal Push"));

  it("„În așteptare”, apoi „42 din 102 retrase”, apoi rezultatul pe portaluri cu eșecurile și motivul lor", async () => {
    const ids = await properties(ORG_A, "a", 102);
    await tick(ids, ORG_A, PUSH, true); await tick(ids, ORG_A, FEED, true);
    await start(ORG_A, USER_A, ids, PUSH, false);
    await start(ORG_A, USER_A, ids, FEED, false);
    let state = await activity();
    expect(state.actions).toHaveLength(1);
    expect(state.actions[0]).toMatchObject({ enabled: false, total: 102, finished: 0, active: true, started: false });
    expect(bulkProgressLine(state.actions[0]!)).toBe(BULK_PROGRESS_WAITING);
    expect(bulkProgressTitle(state.actions[0]!)).toBe("Retragere de pe portaluri");

    const failing = new Set(ids.slice(0, 3));
    const apply: BulkProcessDeps["apply"] = vi.fn<BulkProcessDeps["apply"]>(async (input) => input.selections.map((selection) => (failing.has(input.propertyId)
      ? { portalId: selection.portalId, ok: false, message: "Cont suspendat la portal.", code: "VALIDATION_ERROR" }
      : { portalId: selection.portalId, ok: true, message: "Retras." })));
    await runPortalBulkFeedPass(admin as never, deps(apply));
    await runPortalBulkTick(admin as never, deps(apply), { maxProperties: 42, budgetMs: 60_000 });
    state = await activity();
    expect(bulkProgressLine(state.actions[0]!)).toBe("42 din 102 retrase");

    await runPortalBulkTick(admin as never, deps(apply), { maxProperties: 500, budgetMs: 60_000 });
    state = await activity();
    const action = state.actions[0]!;
    expect(action).toMatchObject({ active: false, finished: 102, total: 102 });
    expect(bulkProgressTitle(action)).toBe("Retragere terminată");
    expect(action.portals.map((portal) => bulkPortalLine(portal, false))).toEqual(["Portal Push: 99 retrase, 3 eșuate", "Portal Feed: 102 retrase"]);
    expect(action.portals[0]!.reasons.map(bulkReasonLine)).toEqual(["3 eșuate: Cont suspendat la portal."]);

    // Închis: nimic mai vechi decât momentul închiderii; o acțiune nouă apare din nou.
    expect((await activity(state.latest as string)).actions).toEqual([]);
    expect((await activity(new Date(Date.parse(state.latest as string) - 1_000).toISOString())).actions).toHaveLength(1);
  });

  it("acțiunile altui utilizator nu apar", async () => {
    const ids = await properties(ORG_B, "b", 2);
    await start(ORG_B, USER_B, ids, PUSH, false);
    expect((await activity()).actions).toEqual([]);
  });
});
