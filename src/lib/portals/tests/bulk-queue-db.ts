// Baza de test (PGlite) a cozii de publicare și retragere în grup, cu migrările reale PB2 și PB3. Date inventate.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { vi } from "vitest";
import type { BulkProcessDeps } from "@/lib/portals/bulk.server";

export const ORG_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", ORG_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
export const USER_A = "a1111111-1111-4111-8111-111111111111", USER_B = "b1111111-1111-4111-8111-111111111111";
export const FEED = "portal-feed", PUSH = "portal-push", SHARED = "portal-comun";
export const PB3_SQL = "drizzle/migrations/0505_pb3_agency_queues.sql";

export let pg: PGlite;
export const all = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await pg.query<T>(sql, params)).rows;
export const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await all<T>(sql, params))[0] as T;
/** Identificator inventat: prima cifră hexazecimală deosebește agențiile. */
export const uuid = (letter: string, n: number) => `${letter}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const orgId = (n: number) => `c${String(n).padStart(7, "0")}-cccc-4ccc-8ccc-cccccccccccc`;
export const userId = (n: number) => `d${String(n).padStart(7, "0")}-dddd-4ddd-8ddd-dddddddddddd`;

/** Clientul minim peste baza de test: exact apelurile pe care le face lucrătorul. */
const JSON_ARGS = new Set(["_accepted", "_skipped", "_portals"]);
const SCALAR = new Set(["start_portal_bulk_job", "portal_bulk_withdraw_feed", "portal_bulk_activity", "portal_bulk_lease_renew", "portal_bulk_lease_release"]);
export const admin = {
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

export const properties = async (org: string, letter: string, count: number, from = 1) => {
  const ids = Array.from({ length: count }, (_, index) => uuid(letter, from + index));
  await pg.query(`INSERT INTO properties(id, organization_id) SELECT unnest($1::uuid[]), $2 ON CONFLICT DO NOTHING`, [ids, org]);
  return ids;
};
export const tick = async (ids: string[], org: string, portal: string, enabled = true) => {
  await pg.query(`INSERT INTO portal_publications(organization_id, property_id, portal_key, enabled, status)
    SELECT $2, unnest($1::uuid[]), $3, $4, CASE WHEN $4 THEN 'published' ELSE 'disabled' END
    ON CONFLICT (organization_id, property_id, portal_key) DO UPDATE SET enabled = EXCLUDED.enabled, status = EXCLUDED.status`, [ids, org, portal, enabled]);
};
export const start = async (org: string, user: string, ids: string[], portal: string, enabled: boolean) =>
  (await admin.rpc("start_portal_bulk_job", { _org: org, _requested_by: user, _accepted: ids.map((id) => ({ property_id: id, portal_key: portal, enabled, promoted: null })), _skipped: [] })).data as
    { job_id: string; queued: number; linked: number; linked_jobs: string[]; replaced: number };
export const statuses = async (where = "true") => Object.fromEntries((await all<{ status: string; n: number }>(`SELECT status, count(*)::int AS n FROM portal_bulk_items WHERE ${where} GROUP BY status`)).map((row) => [row.status, row.n]));
export const okApply = () => vi.fn<BulkProcessDeps["apply"]>(async (input) => input.selections.map((selection) => ({ portalId: selection.portalId, ok: true, message: "Retras." })));
export const deps = (apply: BulkProcessDeps["apply"], over: Partial<BulkProcessDeps> = {}): BulkProcessDeps => ({
  apply, isExternal: (portalId) => portalId !== FEED, feedPortals: () => ({ [FEED]: "Portal Feed" }), pause: async () => {},
  sharedLimit: (portalId) => (portalId === SHARED ? { key: SHARED, limit: 2 } : null), ...over,
});

export async function openBulkDb() {
  pg = new PGlite();
  // Structura existentă, redusă la ce ating cozile; funcțiile vechi sunt cele din producție.
  await pg.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE properties(id uuid PRIMARY KEY, organization_id uuid NOT NULL);
    CREATE TABLE portal_connections(organization_id uuid NOT NULL, portal text NOT NULL, activated boolean NOT NULL DEFAULT false, UNIQUE(organization_id, portal));
    CREATE TABLE portal_publications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, property_id uuid NOT NULL, portal_key text NOT NULL,
      enabled boolean NOT NULL DEFAULT false, status text, last_error text, withdrawn_at timestamptz, promoted boolean NOT NULL DEFAULT false, updated_by uuid,
      UNIQUE(organization_id, property_id, portal_key));
    CREATE TABLE portal_listings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, property_id uuid NOT NULL, portal text NOT NULL, status text, last_error text, external_id text);
    CREATE TABLE audit_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, actor_id uuid, action text, entity text, entity_id uuid, old_values jsonb, new_values jsonb, created_by uuid);
    CREATE TABLE portal_operation_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, portal text NOT NULL, operation text NOT NULL, success boolean NOT NULL, property_id uuid, actor_id uuid, error_code text, error_message text);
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
    -- Coada publicărilor obișnuite, cu coloanele pe care le atinge preluarea joburilor.
    CREATE TABLE portal_publish_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, property_id uuid NOT NULL, portal_key text NOT NULL,
      requested_by uuid, superadmin boolean NOT NULL DEFAULT false, status text NOT NULL DEFAULT 'queued', attempts integer NOT NULL DEFAULT 0,
      next_attempt_at timestamptz NOT NULL DEFAULT now(), locked_at timestamptz, result_ok boolean, result_action text, result_message text,
      created_at timestamptz NOT NULL DEFAULT clock_timestamp(), finished_at timestamptz, operation text NOT NULL DEFAULT 'apply',
      contact_update_requested_by uuid, followup_at timestamptz, claim_token uuid, cancelled_at timestamptz);
    CREATE TABLE portal_publish_fairness(portal_key text PRIMARY KEY, last_claimed_at timestamptz NOT NULL DEFAULT '-infinity');
    CREATE TABLE portal_relay_health(id boolean PRIMARY KEY DEFAULT true CHECK(id), paused_until timestamptz);
    CREATE FUNCTION public.enqueue_portal_contact_update(uuid, uuid, text, uuid, boolean, timestamptz) RETURNS void LANGUAGE sql AS $$ SELECT $$;
  `);
  await pg.exec(readFileSync("drizzle/migrations/0504_pb2_bulk_queue.sql", "utf8"));
  await pg.exec(readFileSync(PB3_SQL, "utf8"));
  return pg;
}
export const activate = async (org: string, portals: string[] = [FEED, PUSH, SHARED]) => {
  await pg.query(`INSERT INTO portal_connections(organization_id, portal, activated) SELECT $1, unnest($2::text[]), true ON CONFLICT DO NOTHING`, [org, portals]);
};
export const resetBulkDb = async () => {
  await pg.exec(`DELETE FROM portal_bulk_items; DELETE FROM portal_bulk_jobs; DELETE FROM portal_publications; DELETE FROM portal_listings; DELETE FROM audit_logs;
    DELETE FROM portal_operation_logs; DELETE FROM properties; DELETE FROM portal_publish_jobs; DELETE FROM portal_publish_fairness; DELETE FROM portal_connections;`);
  await activate(ORG_A); await activate(ORG_B);
};
