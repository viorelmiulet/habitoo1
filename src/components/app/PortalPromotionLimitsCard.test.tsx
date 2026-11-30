// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PortalPromotionLimitsCard, portalHasPromotionLimits } from "./PortalPromotionLimitsCard";

vi.mock("@tanstack/react-start", async (original) => ({
  ...await original<typeof import("@tanstack/react-start")>(),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/portals/promotions/promotion-limits.functions", () => ({
  getPortalPromotionLimits: vi.fn(),
  savePortalPromotionLimits: vi.fn(),
}));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | null = null;
let client: QueryClient | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  client?.clear();
  client = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

const TYPES = [["3", "Premium"], ["6", "Prima Pagină"], ["9", "Top Listă"], ["7", "Reînnoire instant"]] as const;
const view = {
  portalKey: "homezz", portalName: "HomeZZ",
  types: TYPES.map(([key, label]) => ({ key, label, total: key === "3" ? 4 : null, contract: 4, used: key === "3" ? 1 : 0 })),
  agents: [
    { userId: "ana", name: "Ana Pop", cells: Object.fromEntries(TYPES.map(([key]) => [key, key === "3" ? { allocated: 2, used: 1, remaining: 1 } : { allocated: null, used: 0, remaining: null }])) },
    { userId: "bogdan", name: "Bogdan Ilie", cells: Object.fromEntries(TYPES.map(([key]) => [key, { allocated: null, used: 0, remaining: null }])) },
  ],
};

async function render() {
  const { getPortalPromotionLimits } = await import("@/lib/portals/promotions/promotion-limits.functions");
  vi.mocked(getPortalPromotionLimits).mockResolvedValue(view as never);
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["portal-promotion-limits", "homezz", "self"], view);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(<QueryClientProvider client={client!}><PortalPromotionLimitsCard portalId="homezz" /></QueryClientProvider>));
  return container;
}
const setValue = (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => { setter.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
};
const field = (container: HTMLElement, label: string) => container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
const saveButton = (container: HTMLElement) => Array.from(container.querySelectorAll("button")).filter((b) => b.textContent?.startsWith("Salvează"));

describe("PortalPromotionLimitsCard", () => {
  it("tabelul apare doar la portalurile cu promovări, fără Storia și Imobiliare.ro", () => {
    expect(portalHasPromotionLimits("homezz")).toBe(true);
    expect(portalHasPromotionLimits("romimo")).toBe(true);
    expect(portalHasPromotionLimits("imopedia")).toBe(true);
    expect(portalHasPromotionLimits("storia")).toBe(false);
    expect(portalHasPromotionLimits("imobiliare_ro")).toBe(false);
  });

  it("rândul agenției arată contractul portalului, rândurile agenților „folosite / rămase”, cu un singur „Salvează”", async () => {
    const container = await render();
    const agency = container.querySelector("[data-promotion-agency-row]")!;
    expect(agency.textContent).toContain("Total agenție");
    expect(agency.querySelector('[data-promotion-contract="3"]')?.textContent).toContain("Contract portal: 4");
    expect(field(container, "Total agenție Premium").value).toBe("4");
    expect(field(container, "Total agenție Top Listă").value).toBe("");
    const ana = container.querySelector('[data-promotion-agent-row="ana"]')!;
    expect(ana.textContent).toContain("1 folosite / 1 rămase");
    expect(ana.textContent).toContain("0 folosite / nelimitat");
    expect(saveButton(container)).toHaveLength(1);
    expect(saveButton(container)[0]!.disabled).toBe(true);
  });

  it("totalul peste contract și suma peste total blochează salvarea, cu mesajul afișat", async () => {
    const { savePortalPromotionLimits } = await import("@/lib/portals/promotions/promotion-limits.functions");
    const container = await render();
    setValue(field(container, "Total agenție Premium"), "5");
    expect(container.querySelector("[data-promotion-limit-errors]")?.textContent).toContain("Premium: totalul agenției (5) nu poate depăși contractul portalului (4).");
    expect(saveButton(container)[0]!.disabled).toBe(true);
    setValue(field(container, "Total agenție Premium"), "4");
    setValue(field(container, "Bogdan Ilie Premium"), "3");
    expect(container.querySelector("[data-promotion-limit-errors]")?.textContent).toContain("Premium: suma alocărilor pe agenți (5) nu poate depăși totalul agenției (4).");
    expect(saveButton(container)[0]!.disabled).toBe(true);
    expect(savePortalPromotionLimits).not.toHaveBeenCalled();
  });

  it("un singur „Salvează” trimite tot tabelul, iar mesajul HomeZZ rămâne lângă agent", async () => {
    const { savePortalPromotionLimits } = await import("@/lib/portals/promotions/promotion-limits.functions");
    const message = "HomeZZ nu a reținut alocarea. Trimis: Premium 2. HomeZZ arată: Premium 0.";
    vi.mocked(savePortalPromotionLimits).mockResolvedValue({ portalErrors: [{ userId: "bogdan", message }] } as never);
    const container = await render();
    setValue(field(container, "Bogdan Ilie Premium"), "2");
    expect(saveButton(container)[0]!.disabled).toBe(false);
    await act(async () => { saveButton(container)[0]!.click(); });
    expect(savePortalPromotionLimits).toHaveBeenCalledTimes(1);
    expect(savePortalPromotionLimits).toHaveBeenCalledWith({
      data: {
        portalKey: "homezz",
        totals: { "3": 4, "6": null, "9": null, "7": null },
        agents: [
          { userId: "ana", values: { "3": 2, "6": null, "9": null, "7": null } },
          { userId: "bogdan", values: { "3": 2, "6": null, "9": null, "7": null } },
        ],
      },
    });
    for (let i = 0; i < 20 && !container.querySelector("[data-promotion-portal-error]"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    const bogdan = container.querySelector('[data-promotion-agent-row="bogdan"]')!;
    expect(bogdan.querySelector("[data-promotion-portal-error]")?.textContent).toBe(message);
    expect(container.querySelector('[data-promotion-agent-row="ana"] [data-promotion-portal-error]')).toBeNull();
  });
});
