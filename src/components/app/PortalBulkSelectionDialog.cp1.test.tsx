// @vitest-environment jsdom
// CP1: căutarea din fereastra de publicare/retragere în grup nu atinge bifele.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PortalBulkSelectionDialog } from "./PortalBulkSelectionDialog";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const mocks = vi.hoisted(() => ({ overview: vi.fn(), start: vi.fn(), state: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/portals/bulk.functions", () => ({
  getPortalBulkOverview: (input: unknown) => mocks.overview(input),
  getPortalBulkSelectionState: (input: unknown) => mocks.state(input),
  startPortalBulkSelection: (input: unknown) => mocks.start(input),
}));
vi.mock("@/components/app/PortalLogo", () => ({ PortalLogoStack: () => null }));

const portal = (portalId: string, name: string, configured = true) => ({ portalId, name, configured, feedOnly: false, promotionFlag: false, used: 0, limit: null });
const PORTALS = [
  portal("storia", "Storia.ro + OLX.ro"), portal("romimo", "Publi24.ro + Romimo.ro"), portal("cauta-ro", "cauta.ro"),
  portal("inventat-ro", "Inventat.ro"), portal("altul-ro", "Altul.ro", false), portal("vdi", "VDI"), portal("homezz", "HomeZZ"),
];
// PB1: numerele vin de la server; aici, două anunțuri nebifate pe fiecare portal.
const serverState = () => ({ total: 2, blocked: { count: 0, messages: [] }, portals: Object.fromEntries(PORTALS.map((p) => [p.portalId, { change: 2, already: 0, pending: 0, ineligible: { total: 0, text: "" } }])) });

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let client: QueryClient;
async function flush() { await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); }); }
async function render(mode: "publish" | "withdraw" | null, portals = PORTALS) {
  mocks.overview.mockResolvedValue(portals);
  mocks.state.mockResolvedValue(serverState());
  mocks.start.mockResolvedValue({ jobIds: ["job"], queued: 0, skipped: 0, already: 0, pending: 0 });
  if (!root) { container = document.createElement("div"); document.body.append(container); root = createRoot(container); client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }); }
  await act(async () => { root?.render(<QueryClientProvider client={client}><PortalBulkSelectionDialog mode={mode} propertyIds={["a", "b"]} organizationId="org" onClose={() => {}} onStarted={() => {}} /></QueryClientProvider>); });
  await flush();
}
const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === label || b.textContent?.trim() === label);
async function click(label: string) { const b = button(label); expect(b, label).toBeTruthy(); await act(async () => { b?.click(); }); await flush(); }
const input = () => document.querySelector<HTMLInputElement>("[data-portal-search] input");
async function type(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input()!, value);
    input()!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const shown = () => [...document.querySelectorAll("section strong")].map((el) => el.textContent);
const ticked = () => document.querySelector("[data-ticked-portals]")?.textContent;
const sentPortals = () => [...new Set((mocks.start.mock.calls[0]?.[0].data.portals as { portalId: string }[]).map((i) => i.portalId))].sort();

afterEach(() => { act(() => root?.unmount()); root = undefined; container?.remove(); document.body.innerHTML = ""; vi.clearAllMocks(); });

it("bifele ascunse de căutare rămân bifate și pleacă la „Aplică”", async () => {
  await render("publish");
  await click("Selectează VDI");
  await type("olx");
  expect(shown()).toEqual(["Storia.ro + OLX.ro"]);
  expect(ticked()).toBe("1 portal bifat");
  await click("Selectează Storia.ro + OLX.ro");
  expect(ticked()).toBe("2 portaluri bifate");
  await click("Aplică 4 modificări");
  expect(sentPortals()).toEqual(["storia", "vdi"]);
});

it("„Selectează toate” acționează numai pe portalurile găsite și spune câte sunt", async () => {
  await render("publish");
  expect(button("Selectează toate")).toBeTruthy();
  await type("ro");
  // Cinci găsite, dintre care unul neconfigurat, care nu se poate bifa.
  expect(shown()).toHaveLength(5);
  await click("Selectează cele 4 găsite");
  expect(ticked()).toBe("4 portaluri bifate");
  await type("");
  expect(shown()).toHaveLength(7);
  expect(button("Selectează VDI")?.getAttribute("aria-pressed")).toBe("false");
  expect(button("Selectează HomeZZ")?.getAttribute("aria-pressed")).toBe("false");
  await click("Aplică 8 modificări");
  expect(sentPortals()).toEqual(["cauta-ro", "inventat-ro", "romimo", "storia"]);
});

it("fără căutare, „Selectează toate” bifează toate portalurile configurate", async () => {
  await render("withdraw", PORTALS.map((p) => ({ ...p })));
  await click("Selectează toate");
  expect(ticked()).toBe("6 portaluri bifate");
});

it("fără rezultat apare „Niciun portal găsit”, iar închiderea dialogului golește căutarea", async () => {
  await render("publish");
  await type("zzz");
  expect(document.body.textContent).toContain("Niciun portal găsit");
  await click("Arată toate");
  expect(shown()).toHaveLength(7);
  await type("olx");
  await render(null);
  await render("publish");
  expect(input()!.value).toBe("");
  expect(shown()).toHaveLength(7);
});

it("sub 6 portaluri câmpul lipsește", async () => {
  await render("publish", PORTALS.slice(0, 5));
  expect(input()).toBeNull();
  expect(shown()).toHaveLength(5);
});
