// @vitest-environment jsdom
// BS1: one «Salvează» in the card header saves the changed data and then the changed ticks of the free portals.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DevelopmentForm } from './DevelopmentForm';
import { withdrawalQuestion } from '@/lib/developments/portal-draft';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

const mocks = vi.hoisted(() => ({
  calls: [] as string[],
  load: vi.fn(),
  save: vi.fn(),
  update: vi.fn(),
  updateError: null as null | { message: string },
  navigation: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));

vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => mocks.navigation, Link: ({ children, to, ...props }: any) => <a href={to} {...props}>{children}</a> }));
vi.mock('@/hooks/use-session', () => ({ useCurrentUser: () => ({ data: { userId: 'agent-A', isAdmin: true, isSuperadmin: false, organization: { id: 'agency-A' } } }) }));
vi.mock('@/components/app/LocationPicker', () => ({ emptyLocation: { countyName: '', countySirutaCode: null, uatSirutaCode: null, localitySirutaCode: null, localityName: '' }, LocationPicker: () => null }));
vi.mock('@/components/app/PropertyLocationMap', () => ({ PropertyLocationMap: () => null }));
vi.mock('@/components/app/ai/TextCorrectionControl', () => ({ TextCorrectionControl: () => null }));
vi.mock('./DevelopmentDescriptionAiButton', () => ({ DevelopmentDescriptionAiButton: () => null }));
vi.mock('./DevelopmentGallery', () => ({ DevelopmentGallery: () => null }));
vi.mock('./DevelopmentUnits', () => ({ DevelopmentUnits: () => null }));
vi.mock('./DevelopmentPromotions', () => ({ DevelopmentPromotions: () => null }));
vi.mock('@/components/ui/sonner', () => ({ toast: { success: mocks.success, error: mocks.error, info: mocks.info } }));
vi.mock('@/lib/portals/storia/development.functions', () => ({
  getDevelopmentPublishing: async () => ({ connected: true, publication: null, units: [], missingFields: [], contactAgent: null }),
  requestDevelopmentPublishing: vi.fn(),
}));
vi.mock('@/lib/developments/portal-selections.functions', () => ({
  getDevelopmentPortalSelections: (input: unknown) => mocks.load(input),
  getDevelopmentPortalStates: async () => ({ portals: [] }),
  setDevelopmentPortalSelections: (input: unknown) => { mocks.calls.push('portals'); return mocks.save(input); },
  resumeDevelopmentPortalUnits: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  rpc: async () => ({ data: null, error: null }),
  from: () => {
    const q: any = {
      select: () => q, eq: () => q, order: () => q, limit: () => q, maybeSingle: async () => ({ data: null, error: null }),
      then: (resolve: any) => resolve({ data: [], error: null }),
      update: (patch: unknown) => {
        mocks.calls.push('data'); mocks.update(patch);
        return { eq: () => ({ select: () => ({ single: async () => mocks.updateError ? { data: null, error: mocks.updateError } : { data: { id: 'd' }, error: null } }) }) };
      },
    };
    return q;
  },
} }));

const selections = (activeJobs: unknown[] = []) => ({
  portals: [{ id: 'storia', name: 'Storia', parentOnly: false }, { id: 'cauta', name: 'cauta.ro', parentOnly: false }, { id: 'imobli', name: 'imobli.ro', parentOnly: false }],
  selections: [{ development_id: 'd', portal_key: 'cauta', enabled: true }],
  activeJobs,
  job: null,
});
const development = (updatedAt = '1') => ({ id: 'd', organization_id: 'agency-A', name: 'MRM', assigned_to: 'agent-A', updated_at: updatedAt }) as never;

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let qc: QueryClient | undefined;

async function flush() { await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); }); }
async function render(updatedAt = '1') {
  if (!root) {
    container = document.createElement('div'); document.body.append(container); root = createRoot(container);
    qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  }
  const client = qc as QueryClient;
  await act(async () => { root?.render(<QueryClientProvider client={client}><DevelopmentForm key={`d${updatedAt}`} development={development(updatedAt)} /></QueryClientProvider>); });
  await flush();
  return container as HTMLDivElement;
}
const buttons = (c: HTMLElement, text: string) => [...c.querySelectorAll('button')].filter(item => item.textContent === text);
function saveButton(c: HTMLElement) { const all = buttons(c, 'Salvează'); if (all.length !== 1 || !all[0]) throw new Error(`Butoane Salvează: ${all.length}`); return all[0]; }
function checkbox(c: HTMLElement, label: string) {
  const element = c.querySelector(`[aria-label="${label}"]`);
  if (!(element instanceof HTMLButtonElement)) throw new Error(`Lipsește bifa ${label}`);
  return element;
}
async function click(element: HTMLElement) { await act(async () => { element.click(); }); await flush(); }
async function openTab(c: HTMLElement, name: string) {
  const tab = [...c.querySelectorAll('[role="tab"]')].find(item => item.textContent === name);
  if (!tab) throw new Error(`Lipsește fila ${name}`);
  await act(async () => { tab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 })); });
  await flush();
}
async function rename(c: HTMLElement, value: string) {
  const input = c.querySelector<HTMLInputElement>('#development-name');
  if (!input) throw new Error('Lipsește câmpul de nume');
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.calls.length = 0; mocks.updateError = null;
  mocks.load.mockResolvedValue(selections());
  mocks.save.mockResolvedValue({ ok: true, jobId: 'job-1', changes: [] });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  qc?.clear(); container?.remove(); root = undefined; container = undefined; qc = undefined;
  vi.restoreAllMocks();
});

it('fără nicio modificare butonul este dezactivat și este singurul buton de salvare, în toate filele', async () => {
  const c = await render();
  expect(saveButton(c).disabled).toBe(true);
  await openTab(c, 'Publicare');
  expect(saveButton(c).disabled).toBe(true);
  expect([...c.querySelectorAll('button')].filter(item => (item.textContent ?? '').includes('Salvează'))).toHaveLength(1);
  expect(c.textContent).not.toContain('Salvează și publică');
  await openTab(c, 'Unități');
  expect(saveButton(c)).toBeDefined();
});

it('doar date modificate: se salvează datele, bifele nu se trimit', async () => {
  const confirm = vi.spyOn(window, 'confirm');
  const c = await render();
  await rename(c, 'MRM Nord');
  expect(saveButton(c).disabled).toBe(false);
  await click(saveButton(c));
  expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ name: 'MRM Nord' }));
  expect(mocks.calls).toEqual(['data']);
  expect(confirm).not.toHaveBeenCalled();
  expect(mocks.success).toHaveBeenCalledWith('Ansamblul a fost salvat.');
});

it('doar bife modificate: se trimit numai bifele schimbate, datele nu se scriu', async () => {
  const c = await render();
  await openTab(c, 'Publicare');
  await click(checkbox(c, 'imobli.ro'));
  expect(c.textContent).toContain('1 modificare de aplicat');
  expect(saveButton(c).disabled).toBe(false);
  await click(saveButton(c));
  expect(mocks.calls).toEqual(['portals']);
  expect(mocks.save).toHaveBeenCalledWith({ data: { id: 'd', changes: [{ portalKey: 'imobli', enabled: true }] } });
  expect(mocks.update).not.toHaveBeenCalled();
  expect(c.textContent).not.toContain('modificare de aplicat');
  expect(saveButton(c).disabled).toBe(true);
});

it('ambele: întâi datele, apoi bifele, după confirmarea retragerii', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockImplementation(() => { mocks.calls.push('confirm'); return true; });
  const c = await render();
  await rename(c, 'MRM Nord');
  await openTab(c, 'Publicare');
  await click(checkbox(c, 'cauta.ro'));
  await click(checkbox(c, 'imobli.ro'));
  await click(saveButton(c));
  expect(confirm).toHaveBeenCalledWith('Retragi unitățile ansamblului de pe: cauta.ro?');
  expect(mocks.calls).toEqual(['confirm', 'data', 'portals']);
  expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ name: 'MRM Nord' }));
  expect(mocks.save).toHaveBeenCalledWith({ data: { id: 'd', changes: [{ portalKey: 'cauta', enabled: false }, { portalKey: 'imobli', enabled: true }] } });
});

it('refuzul confirmării nu salvează nimic și păstrează ambele modificări', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  const c = await render();
  await rename(c, 'MRM Nord');
  await openTab(c, 'Publicare');
  await click(checkbox(c, 'cauta.ro'));
  await click(saveButton(c));
  expect(mocks.calls).toEqual([]);
  expect(c.textContent).toContain('1 modificare de aplicat');
  expect(checkbox(c, 'cauta.ro').getAttribute('aria-checked')).toBe('false');
  await openTab(c, 'Date ansamblu');
  expect(c.querySelector<HTMLInputElement>('#development-name')?.value).toBe('MRM Nord');
});

it('eroare la date: bifele nu se trimit și rămân pe ecran', async () => {
  mocks.updateError = { message: 'Datele nu au putut fi scrise.' };
  const c = await render();
  await rename(c, 'MRM Nord');
  await openTab(c, 'Publicare');
  await click(checkbox(c, 'imobli.ro'));
  await click(saveButton(c));
  expect(mocks.calls).toEqual(['data']);
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.error).toHaveBeenCalledWith('Datele nu au putut fi scrise.');
  expect(checkbox(c, 'imobli.ro').getAttribute('aria-checked')).toBe('true');
  expect(c.textContent).toContain('1 modificare de aplicat');
});

it('eroare la bife: datele rămân salvate, mesajul spune asta, bifele rămân nesalvate pe ecran și după remontare', async () => {
  mocks.save.mockRejectedValue(new Error('Storia: O operație este deja în curs pe acest portal.'));
  const c = await render();
  await rename(c, 'MRM Nord');
  await openTab(c, 'Publicare');
  await click(checkbox(c, 'imobli.ro'));
  await click(saveButton(c));
  expect(mocks.calls).toEqual(['data', 'portals']);
  expect(mocks.error).toHaveBeenCalledWith('Datele ansamblului au fost salvate, dar bifele portalurilor nu: Storia: O operație este deja în curs pe acest portal.');
  expect(mocks.success).not.toHaveBeenCalled();
  // The page remounts after its data was saved (key with updated_at).
  const again = await render('2');
  await openTab(again, 'Publicare');
  expect(checkbox(again, 'imobli.ro').getAttribute('aria-checked')).toBe('true');
  expect(again.textContent).toContain('1 modificare de aplicat');
  expect(saveButton(again).disabled).toBe(false);
});

it('schimbarea filei nu pierde modificările din nicio zonă', async () => {
  const c = await render();
  await openTab(c, 'Publicare');
  await click(checkbox(c, 'imobli.ro'));
  await openTab(c, 'Date ansamblu');
  await rename(c, 'MRM Nord');
  await openTab(c, 'Unități');
  expect(saveButton(c).disabled).toBe(false);
  await openTab(c, 'Publicare');
  expect(checkbox(c, 'imobli.ro').getAttribute('aria-checked')).toBe('true');
  expect(c.textContent).toContain('1 modificare de aplicat');
  await openTab(c, 'Date ansamblu');
  expect(c.querySelector<HTMLInputElement>('#development-name')?.value).toBe('MRM Nord');
  expect(mocks.calls).toEqual([]);
});

it('portalul ocupat nu este trimis: se salvează numai portalul liber, iar modificarea blocată rămâne', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  const c = await render();
  await openTab(c, 'Publicare');
  await click(checkbox(c, 'cauta.ro'));
  await click(checkbox(c, 'imobli.ro'));
  mocks.load.mockResolvedValue(selections([{ id: 'j1', portal_key: 'cauta', enabled: false, changes: [{ portal_key: 'cauta', enabled: false }], status: 'running', total: 5, processed: 1, result: null, last_error: null }]));
  await click(saveButton(c));
  expect(confirm).not.toHaveBeenCalled();
  expect(mocks.save).toHaveBeenCalledTimes(1);
  expect(mocks.save).toHaveBeenCalledWith({ data: { id: 'd', changes: [{ portalKey: 'imobli', enabled: true }] } });
  expect(checkbox(c, 'cauta.ro').disabled).toBe(true);
  expect(checkbox(c, 'cauta.ro').getAttribute('aria-checked')).toBe('false');
  expect(c.textContent).toContain('1 modificare așteaptă terminarea operației de pe portalul ei.');
  expect(c.textContent).not.toContain('modificare de aplicat');
});

it('«Renunță la modificări» golește bifele și dezactivează butonul', async () => {
  const c = await render();
  await openTab(c, 'Publicare');
  await click(checkbox(c, 'imobli.ro'));
  await click(buttons(c, 'Renunță la modificări')[0] as HTMLButtonElement);
  expect(checkbox(c, 'imobli.ro').getAttribute('aria-checked')).toBe('false');
  expect(saveButton(c).disabled).toBe(true);
});

it('întrebările de confirmare sunt cele de până acum, inclusiv pentru portalul doar cu ansamblu', () => {
  const portals = [{ id: 'cauta', name: 'cauta.ro' }, { id: 'housera', name: 'Housera.ro', parentOnly: true }];
  expect(withdrawalQuestion([{ portalKey: 'housera', enabled: false }], portals)).toBe('Retragi ansamblul de pe: Housera.ro? Unitățile publicate rămân neschimbate.');
  expect(withdrawalQuestion([{ portalKey: 'cauta', enabled: false }, { portalKey: 'housera', enabled: false }], portals)).toBe('Retragi unitățile ansamblului de pe: cauta.ro?\nRetragi ansamblul de pe: Housera.ro? Unitățile publicate rămân neschimbate.');
  expect(withdrawalQuestion([{ portalKey: 'cauta', enabled: true }], portals)).toBe('');
});
