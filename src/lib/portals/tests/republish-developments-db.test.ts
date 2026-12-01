import { expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const ORG = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000009';
const USER = '00000000-0000-4000-8000-000000000002';
const id = (p: string, i: number) => `${p}0000000-0000-4000-8000-${String(i).padStart(12, '0')}`;

async function setup() {
  const db = new PGlite();
  await db.exec(`
    CREATE TABLE properties(id uuid PRIMARY KEY, organization_id uuid);
    CREATE TABLE developments(id uuid PRIMARY KEY, organization_id uuid, status text DEFAULT 'active', deleted_at timestamptz);
    CREATE TABLE development_portal_publications(development_id uuid, portal text DEFAULT 'storia', status text, external_uuid text, desired_active boolean DEFAULT true, UNIQUE(development_id, portal));
    CREATE TABLE development_portal_selections(development_id uuid, portal_key text, enabled boolean, PRIMARY KEY(development_id, portal_key));
    CREATE TABLE portal_republish_batches(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, requested_by uuid,
      scope text, kind text DEFAULT 'republish', portal_keys text[] DEFAULT '{}', status text DEFAULT 'running', total int DEFAULT 0,
      succeeded int DEFAULT 0, failed int DEFAULT 0, skipped int DEFAULT 0, skipped_items jsonb DEFAULT '[]', created_at timestamptz DEFAULT now(), finished_at timestamptz);
    CREATE TABLE storia_development_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), development_id uuid, unit_id uuid, organization_id uuid,
      operation text, status text DEFAULT 'queued', requested_by uuid, created_at timestamptz DEFAULT clock_timestamp());
    CREATE UNIQUE INDEX storia_development_job_active ON storia_development_jobs(development_id, COALESCE(unit_id,'00000000-0000-0000-0000-000000000000'::uuid), operation) WHERE status IN ('queued','running');
    CREATE TABLE portal_publish_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, property_id uuid, portal_key text,
      enabled boolean, promoted boolean, sync_existing boolean, requested_by uuid, superadmin boolean, status text DEFAULT 'queued',
      operation text, republish_batch_id uuid, next_attempt_at timestamptz, result_action text, created_at timestamptz DEFAULT clock_timestamp());
    CREATE UNIQUE INDEX one_active ON portal_publish_jobs(property_id, portal_key) WHERE status IN ('queued','running');
    CREATE TABLE audit_logs(organization_id uuid, actor_id uuid, action text, entity text, entity_id uuid, new_values jsonb);
    CREATE TABLE arm_calls(n int);
    CREATE FUNCTION portal_publish_arm() RETURNS void LANGUAGE plpgsql AS $$ BEGIN INSERT INTO arm_calls VALUES (1); END $$;
    CREATE FUNCTION close_stale_republish_batches(_org uuid) RETURNS integer LANGUAGE sql AS $$ SELECT 0 $$;
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;`);
  await db.exec(readFileSync('drizzle/migrations/0373_republish_developments.sql', 'utf8'));
  return db;
}

async function development(db: PGlite, i: number, o: { org?: string; status?: string; deleted?: boolean; pub?: string; uuid?: string | null; desired?: boolean; selected?: boolean } = {}) {
  await db.query('INSERT INTO developments VALUES($1,$2,$3,$4)', [id('d', i), o.org ?? ORG, o.status ?? 'active', o.deleted ? new Date().toISOString() : null]);
  await db.query('INSERT INTO development_portal_publications(development_id,status,external_uuid,desired_active) VALUES($1,$2,$3,$4)', [id('d', i), o.pub ?? 'published', o.uuid === undefined ? `x${i}` : o.uuid, o.desired ?? true]);
  await db.query('INSERT INTO development_portal_selections VALUES($1,$2,$3)', [id('d', i), 'storia', o.selected ?? true]);
}

function start(db: PGlite, developments: string[], pairs: { property_id: string; portal_key: string }[]) {
  return db.query<{ r: any }>(`SELECT start_portal_republish_batch($1,$2,'all','{}','republish','republish',false,true,'[]',$3,'busy',$4) r`,
    [ORG, USER, JSON.stringify(pairs.map((p) => ({ ...p, next_attempt_at: new Date().toISOString() }))), developments]);
}

it('queues the development first, then its listings, each once, in one transaction', async () => {
  const db = await setup();
  await development(db, 1);
  for (let i = 0; i < 3; i++) await db.query('INSERT INTO properties VALUES($1,$2)', [id('1', i), ORG]);
  const pairs = [0, 1, 2, 1].map((i) => ({ property_id: id('1', i), portal_key: 'lacheie' }));
  const res = (await start(db, [id('d', 1), id('d', 1)], pairs)).rows[0].r;
  expect(res.developments).toBe(1);
  expect(res.queued).toBe(3);
  const dev = (await db.query<any>('SELECT operation, status, republish_batch_id, requested_by, created_at FROM storia_development_jobs')).rows;
  expect(dev).toHaveLength(1);
  expect(dev[0]).toMatchObject({ operation: 'publish', status: 'queued', republish_batch_id: res.batch_id, requested_by: USER });
  const first = (await db.query<any>('SELECT min(created_at) m FROM portal_publish_jobs')).rows[0].m;
  expect(new Date(dev[0].created_at).getTime()).toBeLessThanOrEqual(new Date(first).getTime());
  expect((await db.query<any>('SELECT developments_total, status FROM portal_republish_batches')).rows[0]).toEqual({ developments_total: 1, status: 'running' });
  expect((await db.query<any>("SELECT new_values->>'developments' d FROM audit_logs")).rows[0].d).toBe('1');
  await db.close();
});

it('leaves archived, deleted, unpublished, withdrawn, unselected and foreign developments untouched', async () => {
  const db = await setup();
  await development(db, 1, { status: 'archived' });
  await development(db, 2, { deleted: true });
  await development(db, 3, { pub: 'draft', uuid: null });
  await development(db, 4, { pub: 'withdrawn' });
  await development(db, 5, { selected: false });
  await development(db, 6, { org: OTHER });
  await development(db, 7, { desired: false });
  const res = (await start(db, [1, 2, 3, 4, 5, 6, 7].map((i) => id('d', i)), [])).rows[0].r;
  expect(res.developments).toBe(0);
  expect((await db.query<any>('SELECT count(*)::int c FROM storia_development_jobs')).rows[0].c).toBe(0);
  expect((await db.query<any>('SELECT status FROM portal_republish_batches')).rows[0].status).toBe('done');
  expect((await db.query<any>('SELECT count(*)::int c FROM arm_calls')).rows[0].c).toBe(0);
  await db.close();
});

it('a development already in the queue is not queued twice, and a development-only batch stays open and arms the worker', async () => {
  const db = await setup();
  await development(db, 1);
  await development(db, 2);
  await db.query("INSERT INTO storia_development_jobs(development_id,organization_id,operation) VALUES($1,$2,'publish')", [id('d', 1), ORG]);
  const res = (await start(db, [id('d', 1), id('d', 2)], [])).rows[0].r;
  expect(res.developments).toBe(1);
  expect((await db.query<any>('SELECT count(*)::int c FROM storia_development_jobs')).rows[0].c).toBe(2);
  expect((await db.query<any>('SELECT status FROM portal_republish_batches')).rows[0].status).toBe('running');
  expect((await db.query<any>('SELECT count(*)::int c FROM arm_calls')).rows[0].c).toBe(1);
  await db.close();
});
