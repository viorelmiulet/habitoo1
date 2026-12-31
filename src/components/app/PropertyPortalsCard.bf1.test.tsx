// @vitest-environment jsdom
// BF1 — bifa schimbată de agent nu se pierde la recitirea cardului de portaluri. Date inventate, niciun apel real.
import { act, createRef, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const impl = new Map<unknown, (input: { data: Record<string, unknown> }) => unknown>();
vi.mock("@tanstack/react-start", async (original) => ({
  ...await original<typeof import("@tanstack/react-start")>(),
  useServerFn: (fn: unknown) => async (input: { data: Record<string, unknown> }) => (await impl.get(fn)?.(input)) ?? null,
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a> }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn() } }));
vi.mock("@/hooks/use-session", () => ({ useCurrentUser: () => ({ data: { isSuperadmin: false, roles: ["agency_admin"] } }) }));

import { PropertyPortalsCard, type PropertyPortalsHandle } from "@/components/app/PropertyPortalsCard";
import { enqueuePortalPublishJobs, getPropertiesPortalMatrix, getPropertyPublishJobs, type PropertyPortalCell } from "@/lib/portals.functions";
import { getPropertyFacebookCatalog } from "@/lib/facebook-catalog-listings.functions";
import { toast } from "@/components/ui/sonner";

const A = "imobli";
const B = "locuit";
const P = "romimo";
const cell = (portalId: string, over: Partial<PropertyPortalCell> = {}): PropertyPortalCell => ({
  portalId, portalName: `Portal ${portalId}`, logo: "PX", availability: "available", selected: false, configured: true,
  listingStatus: "none", state: "not_selected", pushSupported: true, lastSyncAt: null, lastError: null, mediaWarning: null,
  externalId: null, publicUrl: null, publicWarning: null, offerLinks: [], olxLinks: [], promotionFlag: false, promoted: false,
  missingRequirements: [], unconfirmedUpdate: false, ...over,
});
const published = (portalId: string, over: Partial<PropertyPortalCell> = {}) =>
  cell(portalId, { selected: true, state: "published", listingStatus: "published", externalId: "x-1", ...over });

/** „Serverul” inventat: bifele salvate, pe proprietate. */
let server: Record<string, PropertyPortalCell[]>;
let jobs: { id: string; portalId: string; status: string; ok: boolean; action: string; message: string | null }[];
type Selection = { portalId: string; enabled: boolean; promoted?: boolean; promotionToggle?: boolean };
let enqueued: Selection[][];
let refuse: Record<string, string>;

let root: Root | undefined;
let client: QueryClient;
let host: HTMLElement;
const handle = createRef<PropertyPortalsHandle>();
const settle = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function render(propertyId = "prop-1") {
  if (!root) {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  }
  act(() => root?.render(<QueryClientProvider client={client}><PropertyPortalsCard ref={handle} propertyId={propertyId} editing /></QueryClientProvider>));
  await settle();
}
/** O recitire a listei, ca după un job terminat, o reverificare sau revenirea în fereastră. */
let tickClock = 0;
async function reread() {
  // Lista se schimbă de fiecare dată (alt portal s-a actualizat), ca după un job terminat.
  tickClock += 1;
  for (const cells of Object.values(server)) for (const c of cells) c.lastSyncAt = new Date(Date.UTC(2026, 0, 1, 10, 0, tickClock)).toISOString();
  await act(async () => { await client.invalidateQueries({ queryKey: ["property-portals-selection"] }); });
  await act(async () => { window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange")); });
  await settle();
}
const box = (id: string) => host.querySelector<HTMLButtonElement>(`#portal-${id}`)!;
const ticked = (id: string) => box(id).getAttribute("aria-checked") === "true";
const click = async (id: string) => { await act(async () => { box(id).click(); }); await settle(); };
const publish = async () => { let out: unknown; await act(async () => { out = await handle.current?.applyPending(); }); await settle(); return out as { portalsQueued: number; failed?: { portalId: string; message: string | null }[] } | null; };
const sentFor = (id: string) => enqueued.at(-1)?.find((s) => s.portalId === id);

beforeEach(() => {
  server = { "prop-1": [published(A), cell(B), published(P, { promotionFlag: true })], "prop-2": [published(A), cell(B)] };
  jobs = []; enqueued = []; refuse = {};
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  impl.clear();
  impl.set(getPropertiesPortalMatrix, ({ data }) => {
    const ids = data["propertyIds"] as string[];
    return { canManage: true, properties: Object.fromEntries(ids.map((id) => [id, (server[id] ?? []).map((c) => ({ ...c }))])) };
  });
  impl.set(getPropertyPublishJobs, () => jobs.map((j) => ({ ...j })));
  impl.set(getPropertyFacebookCatalog, () => ({ enabled: false, canEdit: true, reason: null }));
  impl.set(enqueuePortalPublishJobs, ({ data }) => {
    const selections = data["selections"] as Selection[];
    enqueued.push(selections);
    return { results: selections.map((s) => ({ portalId: s.portalId, portalName: `Portal ${s.portalId}`, queued: !refuse[s.portalId], message: refuse[s.portalId] ?? null })) };
  });
});
afterEach(() => { act(() => root?.unmount()); root = undefined; host?.remove(); client.clear(); vi.clearAllMocks(); });

describe("BF1 — bifele agentului rămân la recitirea listei", () => {
  it("debifarea rezistă la recitiri repetate, iar „Publică” trimite enabled: false", async () => {
    await render();
    expect(ticked(A)).toBe(true);
    await click(A);
    for (let i = 0; i < 4; i++) await reread();
    expect(ticked(A)).toBe(false);
    expect(host.textContent).toContain("Se retrage la următoarea apăsare pe „Publică”.");
    await publish();
    expect(sentFor(A)).toMatchObject({ portalId: A, enabled: false });
  });

  it("o bifare nouă rezistă la fel și pleacă enabled: true", async () => {
    await render();
    await click(B);
    for (let i = 0; i < 3; i++) await reread();
    expect(ticked(B)).toBe(true);
    await publish();
    expect(sentFor(B)).toMatchObject({ portalId: B, enabled: true });
    expect(sentFor(A)).toMatchObject({ enabled: true });
  });

  it("refuzul păstrează schimbarea în ciornă, cu mesajul lui", async () => {
    await render();
    await click(A);
    refuse = { [A]: "Portal imobli: retragerea nu poate porni acum." };
    const out = await publish();
    expect(out?.failed).toEqual([expect.objectContaining({ portalId: A, message: refuse[A] })]);
    expect(toast.error).toHaveBeenCalledWith(refuse[A]);
    await reread();
    expect(ticked(A)).toBe(false);
    refuse = {};
    await publish();
    expect(sentFor(A)).toMatchObject({ enabled: false });
  });

  it("după trimiterea acceptată nu apare vechea bifă, nici cât lista e încă veche", async () => {
    await render();
    await click(A);
    jobs = [{ id: "job-1", portalId: A, status: "running", ok: false, action: "withdrawn", message: null }];
    await publish();
    for (let i = 0; i < 3; i++) { await reread(); expect(ticked(A)).toBe(false); }
    // Portalul confirmă retragerea.
    server["prop-1"] = [cell(A, { state: "withdrawn" }), cell(B), published(P, { promotionFlag: true })];
    jobs = [{ id: "job-1", portalId: A, status: "done", ok: true, action: "withdrawn", message: null }];
    await act(async () => { await client.invalidateQueries({ queryKey: ["property-publish-jobs"] }); });
    await settle();
    await reread();
    expect(ticked(A)).toBe(false);
    // De acum cardul urmează serverul: o bifare făcută în altă parte apare.
    server["prop-1"] = [published(A), cell(B), published(P, { promotionFlag: true })];
    await reread();
    expect(ticked(A)).toBe(true);
  });

  it("schimbarea proprietății golește ciorna", async () => {
    await render("prop-1");
    await click(A);
    await click(B);
    await render("prop-2");
    expect(ticked(A)).toBe(true);
    expect(ticked(B)).toBe(false);
    expect(await publish().then(() => sentFor(A))).toMatchObject({ enabled: true });
    expect(sentFor(B)).toBeUndefined();
  });

  it("„Promovat” trimis direct revine la eroare, cu mesajul dedesubt", async () => {
    await render();
    const promoted = `${P}-promoted`;
    expect(ticked(promoted)).toBe(false);
    refuse = { [P]: "Portal romimo: nu mai ai promovări." };
    await click(promoted);
    expect(enqueued.at(-1)).toEqual([expect.objectContaining({ portalId: P, promotionToggle: true, promoted: true })]);
    expect(ticked(promoted)).toBe(false);
    expect(host.querySelector(`[data-portal-promoted-error="${P}"]`)?.textContent).toContain(refuse[P]);
    // Acceptată: rămâne bifată cât lista e încă veche, apoi urmează serverul.
    refuse = {};
    jobs = [{ id: "job-2", portalId: P, status: "running", ok: false, action: "updated", message: null }];
    await click(promoted);
    await reread();
    expect(ticked(promoted)).toBe(true);
  });
});
