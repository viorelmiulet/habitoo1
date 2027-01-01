// @vitest-environment jsdom
// FB1: Catalog Facebook în fereastra de publicare/retragere în bloc.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FACEBOOK_CATALOG_PORTAL_KEY as FB } from "@/lib/facebook-catalog-status";
import { BULK_STATE_ERROR, BULK_STATE_LOADING, PortalBulkSelectionDialog } from "./PortalBulkSelectionDialog";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const mocks = vi.hoisted(() => ({ overview: vi.fn(), start: vi.fn(), state: vi.fn(), toast: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/portals/bulk.functions", () => ({
  getPortalBulkOverview: (input: unknown) => mocks.overview(input),
  getPortalBulkSelectionState: (input: unknown) => mocks.state(input),
  startPortalBulkSelection: (input: unknown) => mocks.start(input),
}));
vi.mock("@/components/app/PortalLogo", () => ({ PortalLogoStack: () => null }));
vi.mock("@/components/ui/sonner", () => ({ toast: { info: (text: string) => mocks.toast(text), error: vi.fn(), success: vi.fn() } }));

const catalogPortal = { portalId: FB, name: "Catalog Facebook", configured: true, feedOnly: true, promotionFlag: false, used: 1, limit: null };
const storiaPortal = { portalId: "storia", name: "Storia", configured: true, feedOnly: false, promotionFlag: false, used: 0, limit: null };
const IDS = ["a", "b", "c", "d", "e"];
const none = { total: 0, text: "" };
type PortalState = { change: number; already: number; pending: number; ineligible: { total: number; text: string } };
const serverState = (portals: Record<string, PortalState>) => ({ total: IDS.length, blocked: { count: 0, messages: [] as string[] }, portals });

let root: Root | undefined;
let container: HTMLDivElement | undefined;
async function flush() { await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); }); }
async function render(mode: "publish" | "withdraw", portals: unknown[], state: unknown = serverState({})) {
  mocks.overview.mockResolvedValue(portals);
  if (state instanceof Promise || state instanceof Error) mocks.state.mockImplementation(() => (state instanceof Error ? Promise.reject(state) : state));
  else mocks.state.mockResolvedValue(state);
  mocks.start.mockResolvedValue({ jobIds: ["job"], queued: 0, skipped: 0, already: 0, pending: 0 });
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  await act(async () => { root?.render(<QueryClientProvider client={client}><PortalBulkSelectionDialog mode={mode} propertyIds={IDS} organizationId="org" onClose={() => {}} onStarted={(jobIds) => started.push(jobIds)} /></QueryClientProvider>); });
  await flush();
}
const started: string[][] = [];
const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === label || b.textContent?.trim() === label);
async function click(label: string) { const b = button(label); expect(b, label).toBeTruthy(); await act(async () => { b?.click(); }); await flush(); }

afterEach(() => { act(() => root?.unmount()); container?.remove(); document.body.innerHTML = ""; vi.clearAllMocks(); started.length = 0; });

it("publicare: arată câte se publică, câte sunt deja publicate și câte nu sunt eligibile, cu motivul", async () => {
  await render("publish", [catalogPortal, storiaPortal], serverState({
    [FB]: { change: 1, already: 1, pending: 0, ineligible: { total: 2, text: "Fără poze: 1, Fără preț: 1" } },
    storia: { change: 5, already: 0, pending: 0, ineligible: none },
  }));
  await click("Selectează Catalog Facebook");
  const text = document.body.textContent ?? "";
  expect(text).toContain("1 se publică · 1 sunt deja publicate");
  expect(text).toContain("2 nu sunt eligibile și se omit: Fără poze: 1, Fără preț: 1");
  await click("Selectează Storia");
  await click("Aplică 6 modificări");
  // PB1: pleacă selecția și portalurile bifate, nu diferențele calculate în fereastră.
  expect(mocks.start.mock.calls[0]?.[0].data).toEqual({ organizationId: "org", propertyIds: IDS, enabled: true, portals: [{ portalId: FB, promoted: false }, { portalId: "storia", promoted: false }] });
  expect(started).toEqual([["job"]]);
});

it("retragere: numerele serverului, fără verificarea eligibilității", async () => {
  await render("withdraw", [catalogPortal], serverState({ [FB]: { change: 1, already: 3, pending: 0, ineligible: none } }));
  await click("Selectează Catalog Facebook");
  expect(document.body.textContent).toContain("1 se retrag · 3 sunt deja retrase");
  expect(document.body.textContent).not.toContain("eligibil");
  await click("Aplică 1 modificări");
  expect(mocks.start.mock.calls[0]?.[0].data).toEqual({ organizationId: "org", propertyIds: IDS, enabled: false, portals: [{ portalId: FB, promoted: false }] });
});

it("fără catalog în răspunsul serverului: nu apare", async () => {
  await render("publish", [storiaPortal], serverState({ storia: { change: 5, already: 0, pending: 0, ineligible: none } }));
  expect(button("Selectează Catalog Facebook")).toBeUndefined();
  expect(button("Selectează Storia")).toBeTruthy();
});

it("PB1: cât se încarcă starea, nu afirmă nimic și „Aplică” este oprit", async () => {
  let release: (value: unknown) => void = () => {};
  await render("withdraw", [storiaPortal], new Promise((resolve) => { release = resolve; }));
  const text = document.body.textContent ?? "";
  expect(text).toContain(BULK_STATE_LOADING);
  expect(text).not.toContain("deja retrase");
  expect(text).not.toContain("se retrag");
  expect(button("Selectează Storia")).toBeUndefined();
  expect(button("Aplică")?.hasAttribute("disabled")).toBe(true);
  await act(async () => { release(serverState({ storia: { change: 5, already: 0, pending: 0, ineligible: none } })); });
  await flush();
  expect(document.body.textContent).not.toContain(BULK_STATE_LOADING);
  await click("Selectează Storia");
  expect(document.body.textContent).toContain("5 se retrag");
  expect(document.body.textContent).not.toContain("deja retrase");
});

it("PB1: eroare la citire = nicio afirmație „deja retrase”, mesaj clar și „Reîncearcă”", async () => {
  await render("withdraw", [storiaPortal], new Error("citire eșuată"));
  const text = document.body.textContent ?? "";
  expect(text).toContain(BULK_STATE_ERROR);
  expect(text).not.toContain("deja retrase");
  expect(button("Selectează Storia")).toBeUndefined();
  expect(button("Aplică")?.hasAttribute("disabled")).toBe(true);
  expect(mocks.start).not.toHaveBeenCalled();
  mocks.state.mockImplementation(() => Promise.resolve(serverState({ storia: { change: 4, already: 1, pending: 0, ineligible: none } })));
  await click("Reîncearcă");
  expect(document.body.textContent).not.toContain(BULK_STATE_ERROR);
  await click("Selectează Storia");
  expect(document.body.textContent).toContain("4 se retrag · 1 sunt deja retrase");
});

it("PB1: un portal fără stare de la server rămâne necunoscut și nu poate fi bifat", async () => {
  await render("withdraw", [storiaPortal, { ...storiaPortal, portalId: "inventat", name: "Inventat.ro" }], serverState({ storia: { change: 5, already: 0, pending: 0, ineligible: none } }));
  expect(document.body.textContent).toContain("Stare necunoscută");
  expect(button("Selectează Inventat.ro")?.hasAttribute("disabled")).toBe(true);
  expect(document.body.textContent).not.toContain("deja retrase");
});

it("PB1: serverul recitește și nu găsește nimic de schimbat: spune asta și nu pornește niciun lot", async () => {
  await render("withdraw", [storiaPortal], serverState({ storia: { change: 5, already: 0, pending: 0, ineligible: none } }));
  mocks.start.mockResolvedValue({ jobIds: [], queued: 0, skipped: 0, already: 5, pending: 0 });
  await click("Selectează Storia");
  await click("Aplică 5 modificări");
  expect(mocks.toast).toHaveBeenCalledWith("Anunțurile sunt deja retrase de pe portalurile alese.");
  expect(started).toEqual([]);
});
