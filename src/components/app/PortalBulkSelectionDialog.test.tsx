// @vitest-environment jsdom
// FB1: Catalog Facebook în fereastra de publicare/retragere în bloc.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FACEBOOK_CATALOG_PORTAL_KEY as FB } from "@/lib/facebook-catalog-status";
import { catalogBulkCell, withCatalogCells, type CatalogCellState } from "@/lib/portals/bulk-catalog";
import { PortalBulkSelectionDialog } from "./PortalBulkSelectionDialog";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const mocks = vi.hoisted(() => ({ overview: vi.fn(), start: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/portals/bulk.functions", () => ({
  getPortalBulkOverview: (input: unknown) => mocks.overview(input),
  startPortalBulkJob: (input: unknown) => mocks.start(input),
}));
vi.mock("@/components/app/PortalLogo", () => ({ PortalLogoStack: () => null }));

const catalogPortal = { portalId: FB, name: "Catalog Facebook", configured: true, feedOnly: true, promotionFlag: false, used: 1, limit: null };
const storiaPortal = { portalId: "storia", name: "Storia", configured: true, feedOnly: false, promotionFlag: false, used: 0, limit: null };
const storiaCell = { ...catalogBulkCell({ enabled: false, reason: null }), portalId: "storia", portalName: "Storia", blockReason: null };
const state: Record<string, CatalogCellState> = {
  a: { enabled: false, reason: null },
  b: { enabled: true, reason: null },
  c: { enabled: false, reason: "no_images" },
  d: { enabled: false, reason: "no_price" },
};
const cellsFor = withCatalogCells(() => [storiaCell], state);

let root: Root | undefined;
let container: HTMLDivElement | undefined;
async function flush() { await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); }); }
async function render(mode: "publish" | "withdraw", portals: unknown[]) {
  mocks.overview.mockResolvedValue(portals);
  mocks.start.mockResolvedValue({ jobId: "job", queued: 0, skipped: 0 });
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  await act(async () => { root?.render(<QueryClientProvider client={client}><PortalBulkSelectionDialog mode={mode} propertyIds={["a", "b", "c", "d", "e"]} cellsFor={cellsFor} organizationId="org" onClose={() => {}} onStarted={() => {}} /></QueryClientProvider>); });
  await flush();
}
const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === label || b.textContent?.trim() === label);
async function click(label: string) { const b = button(label); expect(b, label).toBeTruthy(); await act(async () => { b?.click(); }); await flush(); }

afterEach(() => { act(() => root?.unmount()); container?.remove(); document.body.innerHTML = ""; vi.clearAllMocks(); });

it("publicare: arată câte se publică, câte sunt deja publicate și câte nu sunt eligibile, cu motivul", async () => {
  await render("publish", [catalogPortal, storiaPortal]);
  await click("Selectează Catalog Facebook");
  const text = document.body.textContent ?? "";
  expect(text).toContain("1 se publică · 1 sunt deja publicate");
  expect(text).toContain("2 nu sunt eligibile și se omit: Fără poze: 1, Fără preț: 1");
  await click("Selectează Storia");
  await click("Aplică 6 modificări");
  const items = mocks.start.mock.calls[0]?.[0].data.items as { propertyId: string; portalId: string; enabled: boolean }[];
  // Catalogul: anunțul eligibil și cele neeligibile (raportate omise de server); cel deja publicat și cel fără stare nu pleacă.
  expect(items.filter((i) => i.portalId === FB).map((i) => i.propertyId)).toEqual(["a", "c", "d"]);
  expect(items.filter((i) => i.portalId === "storia")).toHaveLength(5);
  expect(items.every((i) => i.enabled)).toBe(true);
});

it("retragere: scoate doar bifele existente, fără verificarea eligibilității", async () => {
  await render("withdraw", [catalogPortal]);
  await click("Selectează Catalog Facebook");
  expect(document.body.textContent).toContain("1 se retrag · 3 sunt deja retrase");
  expect(document.body.textContent).not.toContain("eligibil");
  await click("Aplică 1 modificări");
  expect(mocks.start.mock.calls[0]?.[0].data.items).toEqual([{ propertyId: "b", portalId: FB, enabled: false, promoted: false }]);
});

it("fără catalog în răspunsul serverului: nu apare", async () => {
  await render("publish", [storiaPortal]);
  expect(button("Selectează Catalog Facebook")).toBeUndefined();
  expect(button("Selectează Storia")).toBeTruthy();
});
