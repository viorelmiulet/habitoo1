import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ORG = '11111111-1111-4111-8111-111111111111';
const PROP = '22222222-2222-4222-8222-222222222222';
const ACTOR = '33333333-3333-4333-8333-333333333333';
const sql = (name: string) => readFileSync(new URL(`../../../../drizzle/migrations/${name}.sql`, import.meta.url), 'utf8');

let db: PGlite;
/** Minimal query double over the isolated PostgreSQL; no network, secrets or production data. */
const admin = {
  from(table: string) {
    const where: string[] = []; const args: unknown[] = []; let cols = '*'; let order = ''; let limit = '';
    const run = async () => (await db.query(`SELECT ${cols} FROM ${table}${where.length ? ` WHERE ${where.join(' AND ')}` : ''}${order}${limit}`, args)).rows;
    const q = {
      select(c: string) { cols = c; return q; },
      eq(col: string, value: unknown) { args.push(value); where.push(`${col}=$${args.length}`); return q; },
      order(col: string) { order = ` ORDER BY ${col}`; return q; },
      range(from: number, to: number) { limit = ` LIMIT ${to - from + 1} OFFSET ${from}`; return q; },
      maybeSingle: async () => ({ data: (await run())[0] ?? null, error: null }),
      then(resolve: (v: { data: unknown[]; error: null }) => unknown, reject?: (e: unknown) => unknown) { return run().then(data => resolve({ data, error: null }), reject); },
    };
    return q;
  },
};
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: admin }));
vi.mock('@/lib/dynamic-feed-portals.server', () => ({ resolveIndexPortal: async () => null }));
vi.mock('@/lib/portals/publish-schedule.server', () => ({ cancelActiveSchedules: async () => undefined }));
vi.mock('../slots.server', () => ({ ensurePortalSlotAvailable: async () => ({ ok: true }) }));

import { selectedPropertyIdsForPortal } from '@/lib/site-feed/selection.server';
import { enqueuePublishJobsForOrg } from '../publish-enqueue.server';
import { publicationSelected, selectionWasEnabled } from '../selection-state';
import type { PublishJobRow } from '../publish-jobs.server';
import { runMvaWithdrawalJob } from './withdraw.server';

const setup = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TABLE properties(id uuid PRIMARY KEY, organization_id uuid, reference text, status text, publish_status text, deleted_at timestamptz, development_withdrawn_at timestamptz, created_by uuid, assigned_to uuid, updated_by uuid);
  -- IP4: agenția inventată a testului, nemarcată ca demonstrativă (fără rând = nemarcată).
  CREATE TABLE organizations(id uuid PRIMARY KEY, review_demo boolean NOT NULL DEFAULT false);
  CREATE TABLE portal_connections(organization_id uuid, portal text, portal_credentials_encrypted text);
  CREATE TABLE portal_publications(organization_id uuid, property_id uuid, portal_key text, enabled boolean, external_ref text, updated_by uuid, created_by uuid, status text DEFAULT 'synced', withdrawn_at timestamptz, promoted boolean DEFAULT false, imobiliare_mode text);
  CREATE TABLE portal_listings(organization_id uuid, property_id uuid, portal text, external_id text, status text);
  CREATE TABLE audit_logs(organization_id uuid, actor_id uuid, action text, entity text, entity_id uuid, old_values jsonb, new_values jsonb, created_by uuid);
  CREATE TABLE portal_publish_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, property_id uuid, portal_key text, enabled boolean, sync_existing boolean, requested_by uuid NOT NULL, superadmin boolean, operation text DEFAULT 'apply', promoted boolean, imobiliare_promotions jsonb, imobiliare_mode text, ofera_intent text, status text DEFAULT 'queued', attempts integer DEFAULT 0, next_attempt_at timestamptz DEFAULT now());
  CREATE UNIQUE INDEX active_jobs ON portal_publish_jobs(property_id,portal_key) WHERE status IN ('queued','running');
  CREATE FUNCTION portal_publish_arm() RETURNS void LANGUAGE plpgsql AS 'BEGIN RETURN; END';
  CREATE FUNCTION close_stale_portal_publish_jobs(_org uuid) RETURNS void LANGUAGE plpgsql AS 'BEGIN RETURN; END';
  CREATE FUNCTION start_portal_publish_jobs(_org uuid, _property uuid, _actor uuid, _superadmin boolean, _sync_existing boolean, _jobs jsonb) RETURNS text[] LANGUAGE sql AS 'SELECT ARRAY[]::text[]';
  INSERT INTO properties VALUES('${PROP}','${ORG}','HB-1643','active','published',NULL,NULL,'${ACTOR}',NULL,'${ACTOR}');
  INSERT INTO portal_connections VALUES('${ORG}','mvaimobiliare','fixture-encrypted');
  INSERT INTO portal_publications(organization_id,property_id,portal_key,enabled,external_ref,updated_by,created_by) VALUES
    ('${ORG}','${PROP}','mvaimobiliare',true,'HB-1643','${ACTOR}','${ACTOR}'), ('${ORG}','${PROP}','imospot',true,NULL,'${ACTOR}','${ACTOR}');
`;
beforeEach(async () => {
  db = new PGlite();
  await db.exec(setup);
  for (const m of ['0350_mva_durable_withdrawals', '0351_mva_withdraw_queue_snapshot', '0380_portal_deselect_at_enqueue']) await db.exec(sql(m));
});
afterEach(async () => { await db.close(); });

const start = (jobs: unknown[], extra = '') => db.query(`SELECT start_portal_publish_jobs($1,$2,$3,false,true,$4${extra}) AS keys`, [ORG, PROP, ACTOR, JSON.stringify(jobs)]);
const publication = async (portal = 'mvaimobiliare') => (await db.query<{ enabled: boolean; status: string }>('SELECT enabled,status FROM portal_publications WHERE portal_key=$1', [portal])).rows[0];
const jobs = async () => (await db.query('SELECT portal_key,enabled,mva_withdraw_idstr FROM portal_publish_jobs ORDER BY portal_key')).rows;
const job = (): PublishJobRow => ({ id: 'j1', organization_id: ORG, property_id: PROP, portal_key: 'mvaimobiliare', enabled: false, promoted: null,
  sync_existing: true, requested_by: ACTOR, superadmin: false, attempts: 1, mva_withdraw_idstr: 'HB-1643' });

describe('debifarea mvaimobiliare.ro la salvare — PostgreSQL izolat, fără apeluri reale', () => {
  it('debifare + salvare: enabled=false, un job de retragere, anunțul lipsește din feed și retragerea rulează', async () => {
    expect(await selectedPropertyIdsForPortal(ORG, 'mvaimobiliare')).toEqual([PROP]);
    await start([{ portal_key: 'mvaimobiliare', enabled: false }]);
    expect(await publication()).toEqual({ enabled: false, status: 'disabled' });
    expect(await jobs()).toEqual([{ portal_key: 'mvaimobiliare', enabled: false, mva_withdraw_idstr: 'HB-1643' }]);
    expect(await selectedPropertyIdsForPortal(ORG, 'mvaimobiliare')).toEqual([]);
    expect((await db.query('SELECT action,new_values FROM audit_logs')).rows).toEqual([{ action: 'portal.selection_disabled', new_values: { portal: 'mvaimobiliare', selected: false } }]);
    const execute = vi.fn(async () => ({ ok: true }));
    expect(await runMvaWithdrawalJob(admin, job(), execute as never)).toMatchObject({ ok: true, action: 'withdrawn' });
    expect(execute).toHaveBeenCalledWith(expect.objectContaining({ portalId: 'mvaimobiliare', action: 'withdraw', mvaWithdrawIdstr: 'HB-1643' }));
  });

  it('după reîncărcare bifa rămâne debifată, deși rândul publicării există', async () => {
    await start([{ portal_key: 'mvaimobiliare', enabled: false }]);
    const saved = await publication();
    expect(saved).toBeDefined();
    expect(publicationSelected(saved)).toBe(false);
    expect(publicationSelected(undefined)).toBe(false);
  });

  it('bifare din nou: enabled=true, anunțul revine în feed și nu apare altă retragere', async () => {
    await start([{ portal_key: 'mvaimobiliare', enabled: false }]);
    await db.exec(`UPDATE portal_publish_jobs SET status='done'`);
    await start([{ portal_key: 'mvaimobiliare', enabled: true }]);
    expect(await publication()).toEqual({ enabled: false, status: 'disabled' });
    // Salvarea făcută de worker la publicare.
    await db.exec(`UPDATE portal_publications SET enabled=true,status='pending',withdrawn_at=NULL WHERE portal_key='mvaimobiliare'`);
    expect(publicationSelected(await publication())).toBe(true);
    expect(await selectedPropertyIdsForPortal(ORG, 'mvaimobiliare')).toEqual([PROP]);
    expect((await db.query(`SELECT enabled FROM portal_publish_jobs WHERE status='queued'`)).rows).toEqual([{ enabled: true }]);
    const execute = vi.fn();
    expect(await runMvaWithdrawalJob(admin, job(), execute as never)).toMatchObject({ ok: true, action: 'skipped' });
    expect(execute).not.toHaveBeenCalled();
  });

  it('celelalte portaluri: debifate la salvare doar la cererea noului cod; apelul vechi rămâne neschimbat', async () => {
    await start([{ portal_key: 'imospot', enabled: false }]);
    expect(await publication('imospot')).toEqual({ enabled: true, status: 'synced' });
    await db.exec('DELETE FROM portal_publish_jobs');
    await start([{ portal_key: 'imospot', enabled: false }], ',true');
    expect(await publication('imospot')).toEqual({ enabled: false, status: 'disabled' });
    expect(await publication()).toEqual({ enabled: true, status: 'synced' });
    expect(selectionWasEnabled({ savedEnabled: false, wantedEnabled: false, deselectedAtEnqueue: true })).toBe(true);
    expect(selectionWasEnabled({ savedEnabled: false, wantedEnabled: false })).toBe(false);
    expect(selectionWasEnabled({ savedEnabled: false, wantedEnabled: true, deselectedAtEnqueue: true })).toBe(false);
  });

  it('un job deja activ nu schimbă bifa', async () => {
    await db.exec(`INSERT INTO portal_publish_jobs(organization_id,property_id,portal_key,enabled,requested_by,status) VALUES('${ORG}','${PROP}','mvaimobiliare',true,'${ACTOR}','running')`);
    expect((await start([{ portal_key: 'mvaimobiliare', enabled: false }])).rows).toEqual([{ keys: [] }]);
    expect(await publication()).toEqual({ enabled: true, status: 'synced' });
  });

  it('salvarea formularului cere debifarea în aceeași operație cu jobul', async () => {
    const rpc = vi.fn(async () => ({ data: { queued: ['mvaimobiliare'] }, error: null }));
    const out = await enqueuePublishJobsForOrg({ organizationId: ORG, superadmin: true, actorId: ACTOR, loadAdmin: async () => ({ ...admin, rpc }),
      activatedPortalIds: async () => new Set<string>(), data: { propertyId: PROP, syncExisting: true, selections: [{ portalId: 'mvaimobiliare', enabled: false }] } });
    expect(out.results).toEqual([expect.objectContaining({ portalId: 'mvaimobiliare', queued: true })]);
    expect(rpc).toHaveBeenCalledWith('start_portal_publish_jobs_detailed', expect.objectContaining({ _deselect_now: true, _jobs: [expect.objectContaining({ portal_key: 'mvaimobiliare', enabled: false })] }));
  });
});
