// @vitest-environment jsdom
// RS2: «Resincronizează toate» checks first, shows the numbers per development and starts only on request.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ResyncDevelopments } from './ResyncDevelopments';
import type { DevelopmentResyncItem, DevelopmentResyncResult } from '@/lib/developments/resync';
import { canEditAnyDevelopment, countLabel } from '@/lib/developments/resync-view';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

const mocks = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/lib/developments/resync.functions', () => ({ resyncDevelopments: (input: unknown) => mocks.run(input) }));

const item = (patch: Partial<DevelopmentResyncItem> & { id: string; name: string }): DevelopmentResyncItem => ({
  align: { copies: 0, content: 0, texts: 0, images: 0 }, remove: 0, publish: [], storiaRetried: 0, skipped: [], ...patch,
});
function result(mode: 'check' | 'start', developments: DevelopmentResyncItem[]): DevelopmentResyncResult {
  const sum = (pick: (d: DevelopmentResyncItem) => number) => developments.reduce((n, d) => n + pick(d), 0);
  return { mode, developments, totals: {
    developments: developments.length, align: sum(d => d.align.copies), remove: sum(d => d.remove),
    publish: sum(d => d.publish.reduce((n, p) => n + p.units, 0)), storiaRetried: sum(d => d.storiaRetried), skipped: sum(d => d.skipped.length),
  } };
}
const mrm = item({
  id: 'd1', name: 'MRM IMOBILIARE', align: { copies: 3, content: 2, texts: 0, images: 1 },
  publish: [{ portalKey: 'storia', portalName: 'Storia', units: 141 }, { portalKey: 'homezz', portalName: 'HomeZZ', units: 4 }],
  storiaRetried: 5,
  skipped: [{ portalKey: 'imobli', portalName: 'imobli.ro', units: 208, reason: 'O operație este deja în curs pe acest portal.', storiaErrors: false }],
});
const renew = item({ id: 'd2', name: 'Renew Residence 2', remove: 2 });
const quiet = item({ id: 'd3', name: 'Fără nimic' });

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let qc: QueryClient | undefined;
async function flush() { await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); }); }
async function render(canEdit = true) {
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const client = qc;
  await act(async () => { root?.render(<QueryClientProvider client={client}><ResyncDevelopments canEdit={canEdit} /></QueryClientProvider>); });
  await flush();
}
const button = (text: string) => [...document.body.querySelectorAll('button')].find(b => (b.textContent ?? '').trim() === text);
function need(text: string) { const b = button(text); if (!b) throw new Error(`Lipsește butonul ${text}`); return b; }
const dialog = () => document.body.querySelector('[role="dialog"]');
const dialogText = () => dialog()?.textContent ?? '';
async function click(element: HTMLElement) { await act(async () => { element.click(); }); await flush(); }

beforeEach(() => { vi.clearAllMocks(); });
afterEach(async () => {
  await act(async () => root?.unmount());
  qc?.clear(); container?.remove(); root = undefined; container = undefined; qc = undefined;
});

it('nu pornește nimic la deschiderea paginii', async () => {
  await render();
  expect(need('Resincronizează toate').disabled).toBe(false);
  expect(dialog()).toBeNull();
  expect(mocks.run).not.toHaveBeenCalled();
});

it('dialogul arată numerele pe ansamblu, doar pentru ansamblurile cu ceva de făcut', async () => {
  mocks.run.mockResolvedValue(result('check', [mrm, quiet, renew]));
  await render();
  await click(need('Resincronizează toate'));
  expect(mocks.run).toHaveBeenCalledTimes(1);
  expect(mocks.run).toHaveBeenCalledWith({ data: { mode: 'check' } });
  const rows = [...(dialog()?.querySelectorAll('li') ?? [])];
  expect(rows.map(r => r.getAttribute('data-development'))).toEqual(['d1', 'd2']);
  const first = rows[0]?.textContent ?? '';
  expect(first).toContain('MRM IMOBILIARE');
  expect(first).toContain('Copii de aliniat:3');
  expect(first).toContain('Unități de publicat:Storia: 141, HomeZZ: 4');
  expect(first).toContain('Erori Storia de reluat:5');
  expect(first).toContain('Sărite acum:imobli.ro (208 unități) — O operație este deja în curs pe acest portal.');
  expect(first).not.toContain('Copii de șters');
  expect(rows[1]?.textContent).toContain('Copii de șters:2');
  expect(dialogText()).not.toContain('Fără nimic');
  expect(button('Pornește resincronizarea')).toBeDefined();
});

it('nimic de făcut: mesajul „la zi”, fără buton de pornire', async () => {
  mocks.run.mockResolvedValue(result('check', [quiet]));
  await render();
  await click(need('Resincronizează toate'));
  expect(dialogText()).toContain('Toate ansamblurile sunt la zi.');
  expect(dialog()?.querySelectorAll('li')).toHaveLength(0);
  expect(button('Pornește resincronizarea')).toBeUndefined();
  expect(dialog()?.querySelector('[role="alert"]')).toBeNull();
});

it('doar portaluri ocupate: rândul apare, dar nu există buton de pornire', async () => {
  mocks.run.mockResolvedValue(result('check', [item({ id: 'd4', name: 'MRM', skipped: mrm.skipped })]));
  await render();
  await click(need('Resincronizează toate'));
  expect(dialogText()).toContain('Sărite acum');
  expect(dialogText()).not.toContain('Toate ansamblurile sunt la zi.');
  expect(button('Pornește resincronizarea')).toBeUndefined();
});

it('pornirea se trimite o singură dată la două apăsări rapide, apoi apare mesajul de pornire', async () => {
  let finish: (value: DevelopmentResyncResult) => void = () => {};
  mocks.run.mockImplementation(({ data }: { data: { mode: 'check' | 'start' } }) =>
    data.mode === 'check' ? Promise.resolve(result('check', [mrm])) : new Promise<DevelopmentResyncResult>(resolve => { finish = resolve; }));
  await render();
  await click(need('Resincronizează toate'));
  const start = need('Pornește resincronizarea');
  await act(async () => { start.click(); start.click(); });
  await flush();
  expect(mocks.run.mock.calls.filter(call => call[0].data.mode === 'start')).toHaveLength(1);
  // While it works neither button can be pressed again.
  expect([...document.body.querySelectorAll('button')].filter(b => (b.textContent ?? '').includes('Se pornește…'))[0]?.disabled).toBe(true);
  expect(need('Resincronizează toate').disabled).toBe(true);
  await act(async () => { finish(result('start', [mrm])); });
  await flush();
  expect(dialogText()).toContain('Resincronizarea a pornit în fundal.');
  expect(dialogText()).toContain('Progresul pe portal apare în fișa fiecărui ansamblu.');
  expect(button('Pornește resincronizarea')).toBeUndefined();
  expect(mocks.run).toHaveBeenCalledTimes(2);
});

it('verificarea se trimite o singură dată la două apăsări rapide și butonul arată că lucrează', async () => {
  let finish: (value: DevelopmentResyncResult) => void = () => {};
  mocks.run.mockImplementation(() => new Promise<DevelopmentResyncResult>(resolve => { finish = resolve; }));
  await render();
  const open = need('Resincronizează toate');
  await act(async () => { open.click(); open.click(); });
  await flush();
  expect(mocks.run).toHaveBeenCalledTimes(1);
  expect(open.disabled).toBe(true);
  expect(open.textContent).toContain('Se verifică…');
  expect(dialogText()).toContain('Se verifică ansamblurile…');
  await act(async () => { finish(result('check', [quiet])); });
  await flush();
  expect(need('Resincronizează toate').disabled).toBe(false);
});

it('avertismentul de ștergere apare numai când există copii de șters', async () => {
  mocks.run.mockResolvedValue(result('check', [mrm]));
  await render();
  await click(need('Resincronizează toate'));
  expect(dialog()?.querySelector('[role="alert"]')).toBeNull();
  expect(dialogText()).not.toContain('retrase de pe portaluri');
  await click(need('Închide'));

  mocks.run.mockResolvedValue(result('check', [mrm, renew]));
  await click(need('Resincronizează toate'));
  expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe('2 copii vor fi șterse, fiindcă originalele lor au fost șterse, și vor fi retrase de pe portaluri.');
  await click(need('Închide'));

  mocks.run.mockResolvedValue(result('check', [item({ id: 'd5', name: 'Unu', remove: 1 })]));
  await click(need('Resincronizează toate'));
  expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe('1 copie va fi ștearsă, fiindcă originalul ei a fost șters, și va fi retrasă de pe portaluri.');
});

it('fără drept de editare butonul lipsește', async () => {
  await render(false);
  expect(button('Resincronizează toate')).toBeUndefined();
  const mine = { userId: 'u1', isAdmin: false };
  expect(canEditAnyDevelopment(mine, [{ assigned_to: 'u2' }, { assigned_to: null }])).toBe(false);
  expect(canEditAnyDevelopment(mine, [{ assigned_to: 'u2' }, { assigned_to: 'u1' }])).toBe(true);
  expect(canEditAnyDevelopment({ userId: 'a', isAdmin: true }, [{ assigned_to: 'u2' }])).toBe(true);
  expect(canEditAnyDevelopment({ userId: 'a', isAdmin: true }, [])).toBe(false);
  expect(canEditAnyDevelopment(null, [{ assigned_to: 'u1' }])).toBe(false);
});

it('eroarea de server apare în dialog, la verificare și la pornire', async () => {
  mocks.run.mockRejectedValueOnce(new Error('Resincronizarea ansamblurilor nu a putut fi verificată.'));
  await render();
  await click(need('Resincronizează toate'));
  expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe('Resincronizarea ansamblurilor nu a putut fi verificată.');
  expect(button('Pornește resincronizarea')).toBeUndefined();
  await click(need('Închide'));

  mocks.run.mockImplementation(({ data }: { data: { mode: 'check' | 'start' } }) =>
    data.mode === 'check' ? Promise.resolve(result('check', [mrm])) : Promise.reject(new Error('Resincronizarea ansamblurilor nu a putut fi pornită.')));
  await click(need('Resincronizează toate'));
  expect(dialog()?.querySelector('[role="alert"]')).toBeNull();
  await click(need('Pornește resincronizarea'));
  expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe('Resincronizarea ansamblurilor nu a putut fi pornită.');
  expect(dialogText()).not.toContain('Resincronizarea a pornit în fundal.');
  // The numbers stay on screen and the start can be tried again.
  expect(dialogText()).toContain('MRM IMOBILIARE');
  expect(need('Pornește resincronizarea').disabled).toBe(false);
});

it('acordul numeralelor', () => {
  expect(countLabel(1, 'unitate', 'unități')).toBe('1 unitate');
  expect(countLabel(19, 'unitate', 'unități')).toBe('19 unități');
  expect(countLabel(20, 'unitate', 'unități')).toBe('20 de unități');
  expect(countLabel(101, 'copie', 'copii')).toBe('101 copii');
  expect(countLabel(208, 'unitate', 'unități')).toBe('208 unități');
});
