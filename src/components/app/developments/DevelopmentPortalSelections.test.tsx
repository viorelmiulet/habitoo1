// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DevelopmentPortalSelections } from './DevelopmentPortalSelections';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  loadStates: vi.fn(),
  save: vi.fn(),
  legacySave: vi.fn(),
  resume: vi.fn(),
  info: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/lib/developments/portal-selections.functions', () => ({
  getDevelopmentPortalSelections: (input: unknown) => mocks.load(input),
  getDevelopmentPortalStates: (input: unknown) => mocks.loadStates(input),
  setDevelopmentPortalSelections: (input: unknown) => mocks.save(input),
  setDevelopmentPortalSelection: (input: unknown) => mocks.legacySave(input),
  resumeDevelopmentPortalUnits: (input: unknown) => mocks.resume(input),
}));
vi.mock('@/components/ui/sonner', () => ({ toast: { success: mocks.success, error: mocks.error, info: mocks.info } }));

type SelectionsData = {
  portals: { id: string; name: string }[];
  selections: { development_id: string; portal_key: string; enabled: boolean }[];
  activeJobs: Job[];
  job: null | Job;
};

type Job = {
    id: string;
    portal_key: string;
    enabled: boolean;
    changes: { portal_key: string; enabled: boolean }[];
    status: string;
    total: number;
    processed: number;
    result: unknown;
    last_error: string | null;
};

const baseData = (): SelectionsData => ({
  portals: [{ id: 'storia', name: 'Storia' }, { id: 'cauta', name: 'cauta.ro' }, { id: 'imobli', name: 'imobli.ro' }],
  selections: [{ development_id: 'd', portal_key: 'cauta', enabled: true }],
  activeJobs: [],
  job: null,
});

const mounted: { root: Root; container: HTMLDivElement; qc: QueryClient }[] = [];

async function flush() {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
}

async function render(data = baseData(), editable = true) {
  mocks.load.mockResolvedValue(data);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  mounted.push({ root, container, qc });
  await act(async () => {
    root.render(<QueryClientProvider client={qc}><DevelopmentPortalSelections id="d" editable={editable} storiaConnected /></QueryClientProvider>);
  });
  await flush();
  return container;
}

function checkbox(container: HTMLElement, label: string) {
  const element = container.querySelector(`[aria-label="${label}"]`);
  if (!(element instanceof HTMLButtonElement)) throw new Error(`Lipsește bifa ${label}`);
  return element;
}

function button(container: HTMLElement, text: string) {
  const element = [...container.querySelectorAll('button')].find(item => item.textContent === text);
  if (!(element instanceof HTMLButtonElement)) throw new Error(`Lipsește butonul ${text}`);
  return element;
}

async function click(element: HTMLElement) {
  await act(async () => { element.click(); });
  await flush();
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.loadStates.mockResolvedValue({ portals: [] });
  mocks.save.mockResolvedValue({ ok: true, jobId: '8a720502-62a4-4df0-a108-aa83888f2de2', changes: [] });
});

afterEach(async () => {
  while (mounted.length) {
    const item = mounted.pop();
    if (!item) break;
    await act(async () => item.root.unmount());
    item.qc.clear();
    item.container.remove();
  }
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('două bife schimbate nu apelează serverul și afișează 2 modificări de aplicat', async () => {
  const container = await render();
  await click(checkbox(container, 'cauta.ro'));
  await click(checkbox(container, 'imobli.ro'));
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.legacySave).not.toHaveBeenCalled();
  expect(container.textContent).toContain('2 modificări de aplicat');
  expect(button(container, 'Renunță la modificări')).toBeDefined();
});

it('Salvează și publică trimite ambele modificări într-un singur apel', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const container = await render();
  await click(checkbox(container, 'cauta.ro'));
  await click(checkbox(container, 'imobli.ro'));
  await click(button(container, 'Salvează și publică'));
  expect(mocks.save).toHaveBeenCalledTimes(1);
  expect(mocks.save).toHaveBeenCalledWith({ data: { id: 'd', changes: [
    { portalKey: 'cauta', enabled: false },
    { portalKey: 'imobli', enabled: true },
  ] } });
});

it('fără modificări butonul este dezactivat, iar Storia nu poate fi bifată fără cont', async () => {
  const data = baseData();
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mounted.push({ root, container, qc });
  mocks.load.mockResolvedValue(data);
  await act(async () => {
    root.render(<QueryClientProvider client={qc}><DevelopmentPortalSelections id="d" editable storiaConnected={false} /></QueryClientProvider>);
  });
  await flush();
  expect(button(container, 'Salvează și publică').disabled).toBe(true);
  expect(checkbox(container, 'Storia — Cont dezvoltator').disabled).toBe(true);
  expect(container.textContent).not.toContain('Renunță la modificări');
});

it('o debifare cere confirmare, iar la refuz nu se trimite nimic', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const container = await render();
  await click(checkbox(container, 'cauta.ro'));
  await click(button(container, 'Salvează și publică'));
  expect(confirm).toHaveBeenCalledWith('Retragi unitățile ansamblului de pe: cauta.ro?');
  expect(mocks.save).not.toHaveBeenCalled();
  expect(container.textContent).toContain('1 modificare de aplicat');
  expect(checkbox(container, 'cauta.ro').getAttribute('aria-checked')).toBe('false');
});

const job = (id: string, changes: { portal_key: string; enabled: boolean }[], processed: number, total: number, status = 'running'): Job => ({
  id, portal_key: changes[0]?.portal_key ?? '', enabled: changes[0]?.enabled ?? false, changes, status, total, processed, result: null, last_error: null,
});

const withClickImob = () => {
  const data = baseData();
  data.portals.push({ id: 'clickimob', name: 'ClickImob' });
  data.selections.push({ development_id: 'd', portal_key: 'clickimob', enabled: true });
  return data;
};

it('retragere ClickImob în curs: ClickImob este blocat, Storia se poate bifa și salva', async () => {
  const data = withClickImob();
  data.activeJobs = [job('j1', [{ portal_key: 'clickimob', enabled: false }], 3, 9)];
  const container = await render(data);
  const card = checkbox(container, 'ClickImob').closest('label');
  expect(checkbox(container, 'ClickImob').disabled).toBe(true);
  expect(card?.textContent).toContain('Se retrage: 3 din 9 unități');
  expect(checkbox(container, 'Storia — Cont dezvoltator').disabled).toBe(false);
  expect(checkbox(container, 'cauta.ro').disabled).toBe(false);
  expect(button(container, 'Salvează și publică').disabled).toBe(true);
  await click(checkbox(container, 'Storia — Cont dezvoltator'));
  expect(button(container, 'Salvează și publică').disabled).toBe(false);
  await click(button(container, 'Salvează și publică'));
  expect(mocks.save).toHaveBeenCalledTimes(1);
  expect(mocks.save).toHaveBeenCalledWith({ data: { id: 'd', changes: [{ portalKey: 'storia', enabled: true }] } });
  expect(container.textContent).toContain('Operații în curs');
  expect(container.textContent).toContain('Retragere: ClickImob — 3 din 9 unități');
});

it('două operații active: ambele portaluri blocate, fiecare cu progresul ei', async () => {
  const data = withClickImob();
  data.activeJobs = [
    job('j1', [{ portal_key: 'clickimob', enabled: false }], 3, 9),
    job('j2', [{ portal_key: 'storia', enabled: true }], 4, 12, 'queued'),
  ];
  const container = await render(data);
  expect(checkbox(container, 'ClickImob').disabled).toBe(true);
  expect(checkbox(container, 'Storia — Cont dezvoltator').disabled).toBe(true);
  expect(checkbox(container, 'ClickImob').closest('label')?.textContent).toContain('Se retrage: 3 din 9 unități');
  expect(checkbox(container, 'Storia — Cont dezvoltator').closest('label')?.textContent).toContain('Se publică: 4 din 12 unități');
  expect(checkbox(container, 'cauta.ro').disabled).toBe(false);
  expect(checkbox(container, 'imobli.ro').disabled).toBe(false);
  expect(checkbox(container, 'cauta.ro').closest('label')?.textContent).not.toContain('Se ');
  expect(container.textContent).toContain('Retragere: ClickImob — 3 din 9 unități');
  expect(container.textContent).toContain('Publicare: Storia — 4 din 12 unități');
});

it('portalul doar cu ansamblu arată că ansamblul se trimite, fără numărători', async () => {
  const data = baseData();
  (data.portals as { id: string; name: string; parentOnly?: boolean }[]).push({ id: 'housera', name: 'Housera.ro', parentOnly: true });
  data.activeJobs = [job('j1', [{ portal_key: 'housera', enabled: true }], 0, 0)];
  const container = await render(data);
  const card = checkbox(container, 'Housera.ro').closest('label');
  expect(checkbox(container, 'Housera.ro').disabled).toBe(true);
  expect(card?.textContent).toContain('Ansamblul se trimite către portal.');
  expect(card?.textContent).not.toContain('Se publică:');
  expect(container.textContent).toContain('Publicare: Housera.ro — ansamblul se trimite către portal.');
});

it('modificarea nesalvată rămâne după terminarea operației de pe alt portal', async () => {
  vi.useFakeTimers();
  const runningData = withClickImob();
  runningData.activeJobs = [job('j1', [{ portal_key: 'clickimob', enabled: false }], 3, 9)];
  const doneData = withClickImob();
  doneData.selections = doneData.selections.map(item => item.portal_key === 'clickimob' ? { ...item, enabled: false } : item);
  doneData.job = { ...job('j1', [{ portal_key: 'clickimob', enabled: false }], 9, 9, 'done'), result: { succeeded: [], failed: [] } };
  mocks.load.mockResolvedValueOnce(runningData).mockResolvedValue(doneData);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mounted.push({ root, container, qc });
  await act(async () => {
    root.render(<QueryClientProvider client={qc}><DevelopmentPortalSelections id="d" editable storiaConnected /></QueryClientProvider>);
    await vi.advanceTimersByTimeAsync(30);
  });
  await act(async () => { await vi.advanceTimersByTimeAsync(30); });
  await act(async () => { checkbox(container, 'imobli.ro').click(); });
  expect(container.textContent).toContain('1 modificare de aplicat');
  expect(mocks.loadStates).toHaveBeenCalledTimes(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
  expect(container.textContent).not.toContain('Operații în curs');
  expect(container.textContent).toContain('Ultima operație — ClickImob');
  expect(checkbox(container, 'ClickImob').disabled).toBe(false);
  expect(checkbox(container, 'imobli.ro').getAttribute('aria-checked')).toBe('true');
  expect(container.textContent).toContain('1 modificare de aplicat');
  expect(mocks.loadStates).toHaveBeenCalledTimes(2);
});

it('portalul blocat între timp nu este trimis la salvare, iar modificarea lui rămâne', async () => {
  vi.useFakeTimers();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const busyData = baseData();
  busyData.activeJobs = [job('j1', [{ portal_key: 'cauta', enabled: false }], 1, 5)];
  mocks.load.mockResolvedValueOnce(baseData()).mockResolvedValue(busyData);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mounted.push({ root, container, qc });
  await act(async () => {
    root.render(<QueryClientProvider client={qc}><DevelopmentPortalSelections id="d" editable storiaConnected /></QueryClientProvider>);
    await vi.advanceTimersByTimeAsync(30);
  });
  await act(async () => { await vi.advanceTimersByTimeAsync(30); });
  await act(async () => { checkbox(container, 'cauta.ro').click(); });
  await act(async () => { checkbox(container, 'imobli.ro').click(); });
  expect(container.textContent).toContain('2 modificări de aplicat');
  await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
  expect(checkbox(container, 'cauta.ro').disabled).toBe(true);
  expect(container.textContent).toContain('1 modificare de aplicat');
  expect(container.textContent).toContain('1 modificare așteaptă terminarea operației de pe portalul ei.');
  const confirm = vi.mocked(window.confirm);
  await act(async () => { button(container, 'Salvează și publică').click(); await vi.advanceTimersByTimeAsync(30); });
  expect(confirm).not.toHaveBeenCalled();
  expect(mocks.save).toHaveBeenCalledTimes(1);
  expect(mocks.save).toHaveBeenCalledWith({ data: { id: 'd', changes: [{ portalKey: 'imobli', enabled: true }] } });
  expect(checkbox(container, 'cauta.ro').getAttribute('aria-checked')).toBe('false');
  expect(container.textContent).not.toContain('modificare de aplicat');
  expect(container.textContent).toContain('1 modificare așteaptă terminarea operației de pe portalul ei.');
});

it('fără operații active ecranul arată ca până acum: fără rânduri de progres, cu rezultatul ultimei operații', async () => {
  const data = baseData();
  data.job = { ...job('j0', [{ portal_key: 'storia', enabled: true }, { portal_key: 'imobli', enabled: true }], 10, 12, 'error'), last_error: 'Operația s-a oprit.', result: {
    succeeded: [{ propertyId: 'p1' }, { propertyId: 'p2', skip: true }],
    failed: [{ propertyId: 'p3', reference: 'HB-1', reason: 'Lipsește prețul.' }],
  } };
  const container = await render(data);
  for (const label of ['Storia — Cont dezvoltator', 'cauta.ro', 'imobli.ro']) expect(checkbox(container, label).disabled).toBe(false);
  expect(button(container, 'Salvează și publică').disabled).toBe(true);
  expect(container.textContent).not.toContain('Operații în curs');
  expect(container.textContent).not.toContain('Se publică');
  expect(container.textContent).not.toContain('Se retrage');
  expect(container.textContent).not.toContain('așteaptă terminarea');
  expect(container.textContent).toContain('Ultima operație — Storia, imobli.ro');
  expect(container.textContent).toContain('1 unități procesate, 1 sărite, 3 eșuate.');
  expect(container.textContent).toContain('Operația s-a oprit.');
  expect(container.textContent).toContain('HB-1: Lipsește prețul.');
});

it('eroarea serverului păstrează ciorna și afișează mesajul primit', async () => {
  mocks.save.mockRejectedValue(new Error('Storia: contul dezvoltator nu este conectat.'));
  const container = await render();
  await click(checkbox(container, 'imobli.ro'));
  await click(button(container, 'Salvează și publică'));
  expect(checkbox(container, 'imobli.ro').getAttribute('aria-checked')).toBe('true');
  expect(container.textContent).toContain('1 modificare de aplicat');
  expect(mocks.error).toHaveBeenCalledWith('Storia: contul dezvoltator nu este conectat.');
});

it('răspunsul fără schimbări golește ciorna fără mesaj de pornire', async () => {
  mocks.save.mockResolvedValue({ ok: true, jobId: null, changes: [] });
  const container = await render();
  await click(checkbox(container, 'imobli.ro'));
  await click(button(container, 'Salvează și publică'));
  expect(mocks.success).not.toHaveBeenCalled();
  expect(container.textContent).not.toContain('1 modificare de aplicat');
  expect(checkbox(container, 'imobli.ro').getAttribute('aria-checked')).toBe('false');
});

it('afișează starea la portalul bifat și nimic la cele nebifate', async () => {
  mocks.loadStates.mockResolvedValue({ portals: [
    { portalId: 'cauta', total: 5, published: 3, errors: 1, unpublished: 1, covered: true, selected: 5 },
    { portalId: 'storia', total: 5, published: 4, errors: 0, unpublished: 1, covered: true, selected: 5, developmentState: 'published' },
    { portalId: 'imobli', total: 5, published: 2, errors: 0, unpublished: 3, covered: true, selected: 5 },
  ] });
  const container = await render();
  expect(container.textContent).toContain('3 din 5 unități publicate · 1 cu erori');
  expect(container.textContent).not.toContain('4 din 5 unități publicate');
  expect(container.textContent).not.toContain('2 din 5 unități publicate');
  expect(container.textContent).not.toContain('Ansamblul: Publicat');
});

it('portalul neacoperit afișează numai unitățile bifate', async () => {
  const data = baseData();
  data.selections.push({ development_id: 'd', portal_key: 'imobli', enabled: true });
  mocks.loadStates.mockResolvedValue({ portals: [{ portalId: 'imobli', total: 5, published: 0, errors: 0, unpublished: 0, covered: false, selected: 2 }] });
  const container = await render(data);
  expect(container.textContent).toContain('2 din 5 unități bifate');
  expect(container.textContent).not.toContain('0 din 5 unități publicate');
});

it('starea nu se reîncarcă la fiecare 3 secunde', async () => {
  vi.useFakeTimers();
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mounted.push({ root, container, qc });
  mocks.load.mockResolvedValue(baseData());
  await act(async () => {
    root.render(<QueryClientProvider client={qc}><DevelopmentPortalSelections id="d" editable storiaConnected /></QueryClientProvider>);
    await vi.advanceTimersByTimeAsync(30);
  });
  expect(mocks.loadStates).toHaveBeenCalledTimes(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
  expect(mocks.load).toHaveBeenCalledTimes(2);
  expect(mocks.loadStates).toHaveBeenCalledTimes(1);
});

it('starea se reîncarcă când operația în curs se termină', async () => {
  vi.useFakeTimers();
  const running = baseData();
  running.activeJobs = [job('8a720502-62a4-4df0-a108-aa83888f2de2', [{ portal_key: 'cauta', enabled: true }], 1, 3)];
  mocks.load.mockResolvedValueOnce(running).mockResolvedValue(baseData());
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mounted.push({ root, container, qc });
  await act(async () => {
    root.render(<QueryClientProvider client={qc}><DevelopmentPortalSelections id="d" editable storiaConnected /></QueryClientProvider>);
    await vi.advanceTimersByTimeAsync(30);
  });
  expect(mocks.loadStates).toHaveBeenCalledTimes(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
  expect(mocks.loadStates).toHaveBeenCalledTimes(2);
});

it('cardul Housera arată starea ansamblului, linkul public și motivul refuzului, fără numărători de unități', async () => {
  const data = baseData();
  (data.portals as { id: string; name: string; parentOnly?: boolean }[]).push({ id: 'housera', name: 'Housera.ro', parentOnly: true });
  data.selections.push({ development_id: 'd', portal_key: 'housera', enabled: true });
  mocks.loadStates.mockResolvedValue({ portals: [{
    portalId: 'housera', total: 0, published: 0, errors: 0, unpublished: 0, covered: true, selected: 0, parentOnly: true, developmentState: 'error',
    development: { status: 'rejected', label: 'Respins de Housera', url: null, error: 'Housera a respins ansamblul: titlu neclar.', note: null },
  }] });
  const container = await render(data);
  const card = checkbox(container, 'Housera.ro').closest('label');
  expect(card?.textContent).toContain('Se publică doar ansamblul; unitățile nu sunt bifate automat.');
  expect(card?.textContent).toContain('Ansamblul: Respins de Housera');
  expect(card?.querySelector('[role="alert"]')?.textContent).toBe('Housera a respins ansamblul: titlu neclar.');
  expect(card?.textContent).not.toContain('unități publicate');

  mocks.loadStates.mockResolvedValue({ portals: [{
    portalId: 'housera', total: 0, published: 0, errors: 0, unpublished: 0, covered: true, selected: 0, parentOnly: true, developmentState: 'published',
    development: { status: 'published', label: 'Publicat', url: 'https://housera.ro/ansamblu/nord', error: null, note: null },
  }] });
  await click(button(container, 'Actualizează starea'));
  const link = checkbox(container, 'Housera.ro').closest('label')?.querySelector('a');
  expect(link?.getAttribute('href')).toBe('https://housera.ro/ansamblu/nord');
  expect(link?.textContent).toBe('Vezi pe Housera.ro');

  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  await click(checkbox(container, 'Housera.ro'));
  await click(button(container, 'Salvează și publică'));
  expect(confirm).toHaveBeenCalledWith('Retragi ansamblul de pe: Housera.ro? Unitățile publicate rămân neschimbate.');
  expect(mocks.save).not.toHaveBeenCalled();
  confirm.mockRestore();
});

const unitState = (portalId: string, remaining?: number) => ({ portalId, total: 208, published: 67, errors: 0, unpublished: 141, covered: true, selected: 67, ...(remaining ? { remaining } : {}) });

it('PP3: butonul apare numai cu unități rămase pe un portal bifat și pornește reluarea doar pentru el', async () => {
  const data = baseData();
  data.selections.push({ development_id: 'd', portal_key: 'storia', enabled: true });
  mocks.loadStates.mockResolvedValue({ portals: [unitState('storia', 141), unitState('cauta'), unitState('imobli', 5)] });
  mocks.resume.mockResolvedValue({ ok: true, jobId: '8a720502-62a4-4df0-a108-aa83888f2de2', total: 141, message: null });
  const container = await render(data);
  const buttons = [...container.querySelectorAll('button')].filter(item => item.textContent?.startsWith('Reia unitățile rămase'));
  expect(buttons.map(item => item.textContent)).toEqual(['Reia unitățile rămase (141)']);
  expect(checkbox(container, 'Storia — Cont dezvoltator').closest('label')?.contains(buttons[0] ?? null)).toBe(true);
  await click(button(container, 'Reia unitățile rămase (141)'));
  expect(mocks.resume).toHaveBeenCalledTimes(1);
  expect(mocks.resume).toHaveBeenCalledWith({ data: { id: 'd', portalKey: 'storia' } });
  expect(mocks.save).not.toHaveBeenCalled();
  expect(checkbox(container, 'Storia — Cont dezvoltator').getAttribute('aria-checked')).toBe('true');
  expect(container.textContent).not.toContain('modificare de aplicat');
  expect(mocks.success).toHaveBeenCalledTimes(1);
});

it('PP3: butonul dispare cât portalul lucrează, la portalul doar cu ansamblu și fără drept de editare', async () => {
  const data = baseData();
  (data.portals as { id: string; name: string; parentOnly?: boolean }[]).push({ id: 'housera', name: 'Housera.ro', parentOnly: true });
  data.selections.push({ development_id: 'd', portal_key: 'storia', enabled: true }, { development_id: 'd', portal_key: 'housera', enabled: true });
  data.activeJobs = [job('j1', [{ portal_key: 'storia', enabled: true }], 3, 141)];
  mocks.loadStates.mockResolvedValue({ portals: [unitState('storia', 138), unitState('cauta', 2), { ...unitState('housera', 4), parentOnly: true }] });
  const container = await render(data);
  expect([...container.querySelectorAll('button')].map(item => item.textContent).filter(text => text?.startsWith('Reia'))).toEqual(['Reia unitățile rămase (2)']);
  expect(checkbox(container, 'Storia — Cont dezvoltator').closest('label')?.textContent).toContain('Se publică: 3 din 141 unități');

  const idle = baseData();
  idle.selections.push({ development_id: 'd', portal_key: 'storia', enabled: true });
  const readOnly = await render(idle, false);
  expect(readOnly.textContent).not.toContain('Reia unitățile rămase');
});

it('PP3: fără nimic de reluat apare mesajul primit, fără mesaj de pornire; refuzul arată motivul', async () => {
  mocks.loadStates.mockResolvedValue({ portals: [unitState('cauta', 1)] });
  mocks.resume.mockResolvedValueOnce({ ok: true, jobId: null, total: 0, message: 'Toate unitățile sunt deja trimise pe acest portal.' });
  const container = await render();
  await click(button(container, 'Reia unitățile rămase (1)'));
  expect(mocks.info).toHaveBeenCalledWith('Toate unitățile sunt deja trimise pe acest portal.');
  expect(mocks.success).not.toHaveBeenCalled();
  mocks.resume.mockRejectedValueOnce(new Error('cauta.ro: O operație este deja în curs pe acest portal.'));
  await click(button(container, 'Reia unitățile rămase (1)'));
  expect(mocks.error).toHaveBeenCalledWith('cauta.ro: O operație este deja în curs pe acest portal.');
});

