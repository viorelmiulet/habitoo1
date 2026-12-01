import { expect, it } from 'vitest';
import {
  developmentCountText,
  planRepublishWithDevelopments,
  republishStartArgs,
  selectRepublishDevelopments,
  type RepublishDevelopment,
  type RepublishDevelopmentPublication,
} from '@/lib/portals/republish';
import { loadRepublishDevelopments } from '@/lib/portals/republish.server';
import { republishDoneText } from '@/components/app/PortalRepublishDialog';

const dev = (id: string, over: Partial<RepublishDevelopment> = {}): RepublishDevelopment => ({ id, status: 'active', deleted_at: null, assigned_to: 'me', created_by: 'other', ...over });
const pub = (id: string, over: Partial<RepublishDevelopmentPublication> = {}): RepublishDevelopmentPublication => ({ development_id: id, portal: 'storia', status: 'published', external_uuid: `uuid-${id}`, desired_active: true, ...over });
const base = { scope: 'all' as const, userId: 'me', portalFilter: null, connectedPortals: new Set(['storia']) };
const sel = (id: string, enabled = true) => ({ development_id: id, portal_key: 'storia', enabled });

it('includes only active developments already published and still selected', () => {
  const out = selectRepublishDevelopments({
    ...base,
    developments: [dev('live'), dev('archived', { status: 'archived' }), dev('draft', { status: 'draft' }), dev('deleted', { deleted_at: '2026-01-01' }),
      dev('never'), dev('withdrawn'), dev('pending'), dev('unselected'), dev('stopped')],
    publications: [pub('live'), pub('archived'), pub('draft'), pub('deleted'), pub('never', { status: 'draft', external_uuid: null }),
      pub('withdrawn', { status: 'withdrawn' }), pub('pending', { status: 'pending' }), pub('unselected'), pub('stopped', { desired_active: false })],
    selections: [sel('live'), sel('archived'), sel('draft'), sel('deleted'), sel('never'), sel('withdrawn'), sel('pending'), sel('unselected', false), sel('stopped')],
  });
  expect(out).toEqual([{ developmentId: 'live', portalId: 'storia' }]);
});

it('never publishes on a platform the development is not on, and honours the portal filter and the account connection', () => {
  const input = { developments: [dev('a')], publications: [pub('a'), pub('a', { portal: 'imobiliare' })], selections: [sel('a'), { development_id: 'a', portal_key: 'imobiliare', enabled: true }] };
  expect(selectRepublishDevelopments({ ...base, ...input })).toEqual([{ developmentId: 'a', portalId: 'storia' }]);
  expect(selectRepublishDevelopments({ ...base, ...input, portalFilter: ['lacheie'] })).toEqual([]);
  expect(selectRepublishDevelopments({ ...base, ...input, portalFilter: ['storia'] })).toHaveLength(1);
  expect(selectRepublishDevelopments({ ...base, ...input, connectedPortals: new Set() })).toEqual([]);
});

it('"mine" keeps only the developments the agent is responsible for', () => {
  const input = { developments: [dev('own'), dev('other', { assigned_to: 'x' }), dev('created', { assigned_to: null, created_by: 'me' })], publications: [pub('own'), pub('other'), pub('created')], selections: [sel('own'), sel('other'), sel('created')] };
  expect(selectRepublishDevelopments({ ...base, ...input, scope: 'mine' }).map((d) => d.developmentId)).toEqual(['own', 'created']);
});

it('queues each listing once, after its development, and leaves Storia units to the confirmed investment', () => {
  const plan = planRepublishWithDevelopments({
    developments: [{ developmentId: 'd1', portalId: 'storia' }, { developmentId: 'd2', portalId: 'storia' }],
    unitDevelopment: new Map([['u1', 'd1'], ['u2', 'd2'], ['u3', 'd-not-published']]),
    pairs: [
      { propertyId: 'p1', portalId: 'lacheie' }, { propertyId: 'u2', portalId: 'lacheie' }, { propertyId: 'u1', portalId: 'lacheie' },
      { propertyId: 'u1', portalId: 'lacheie' }, { propertyId: 'u1', portalId: 'storia' }, { propertyId: 'u3', portalId: 'storia' },
      { propertyId: 'u3', portalId: 'imobiliare' }, { propertyId: 'p1', portalId: 'storia' },
    ],
  });
  expect(plan.developmentIds).toEqual(['d1', 'd2']);
  expect(plan.pairs).toEqual([
    { propertyId: 'u1', portalId: 'lacheie' }, { propertyId: 'u2', portalId: 'lacheie' },
    { propertyId: 'p1', portalId: 'lacheie' }, { propertyId: 'u3', portalId: 'imobiliare' }, { propertyId: 'p1', portalId: 'storia' },
  ]);
});

it('sends the developments with the atomic start and keeps the old call shape without them', () => {
  const args = { organizationId: 'o', userId: 'u', scope: 'all' as const, portalKeys: [], kind: 'republish' as const, operation: 'republish' as const, superadmin: false, syncExisting: true, skippedItems: [], pairs: [], busyMessage: 'b' };
  expect(republishStartArgs({ ...args, developments: ['d1'] })._developments).toEqual(['d1']);
  expect('_developments' in republishStartArgs(args)).toBe(false);
});

it('reads every page of developments, publications and attached listings', async () => {
  const rows: Record<string, any[]> = {
    developments: Array.from({ length: 1500 }, (_, i) => dev(`d${i}`)),
    development_portal_publications: Array.from({ length: 1500 }, (_, i) => pub(`d${i}`)),
    development_portal_selections: Array.from({ length: 1500 }, (_, i) => sel(`d${i}`)),
    portal_connections: [{ portal: 'storia_developer', status: 'connected' }],
    properties: Array.from({ length: 2300 }, (_, i) => ({ id: `u${i}`, development_id: `d${i % 1500}` })),
  };
  const ranges: string[] = [];
  const admin = { from: (table: string) => {
    let data = rows[table] ?? [];
    const q: any = { select: () => q, eq: () => q, is: () => q, not: () => q, order: () => q,
      in: (column: string, values: string[]) => { data = data.filter((r) => values.includes(r[column])); return q; },
      range: async (from: number, to: number) => { ranges.push(`${table}:${from}`); return { data: data.slice(from, to + 1), error: null }; } };
    return q;
  } };
  const out = await loadRepublishDevelopments(admin, { organizationId: 'o', userId: 'me', scope: 'all', portalFilter: null });
  expect(out.developments).toHaveLength(1500);
  expect(out.unitDevelopment.size).toBe(2300);
  expect(ranges).toContain('developments:1000');
  expect(ranges).toContain('properties:2000');
});

it('aborts instead of returning a partial selection when a read fails', async () => {
  const q: any = { select: () => q, eq: () => q, is: () => q, not: () => q, in: () => q, order: () => q, range: async () => ({ data: null, error: { message: 'timeout' } }) };
  await expect(loadRepublishDevelopments({ from: () => q }, { organizationId: 'o', userId: 'me', scope: 'all', portalFilter: null })).rejects.toThrow('timeout');
});

it('reports developments and listings separately', () => {
  expect(developmentCountText(1)).toBe('1 ansamblu');
  expect(developmentCountText(3)).toBe('3 ansambluri');
  expect(developmentCountText(20)).toBe('20 de ansambluri');
  expect(republishDoneText({ succeeded: 4, failed: 1 })).toBe('Republicare terminată: 4 reușite, 1 erori');
  expect(republishDoneText({ succeeded: 4, failed: 1, listingsQueued: 5, developments: { total: 2, failed: 1 } }))
    .toBe('Republicare terminată: 2 ansambluri și 5 anunțuri în coadă, 2 erori');
});
