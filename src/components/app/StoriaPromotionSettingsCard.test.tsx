// @vitest-environment jsdom
// PR2 — ecranul de setări al promovărilor Storia: „Nelimitat”, salvarea numai a modificărilor și resetarea cu confirmare. Date inventate.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StoriaPromotionSettingsCard } from "./StoriaPromotionSettingsCard";

vi.mock("@tanstack/react-start", async (original) => ({ ...await original<typeof import("@tanstack/react-start")>(), useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/portals/storia/promotions.functions", () => ({ getStoriaPromotionSettings: vi.fn(), saveStoriaPromotionSettings: vi.fn(), resetStoriaPromotionUsage: vi.fn() }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() } }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | null = null, client: QueryClient | null = null;
afterEach(() => { if (root) act(() => root!.unmount()); root = null; client?.clear(); client = null; document.body.innerHTML = ""; vi.clearAllMocks(); });

const base = {
  organizationId: "org", canManage: true, connected: true, hasPromotionRight: true, agentsCanPromote: false, typesFetchedAt: "2026-12-29T08:00:00.000Z", typesStale: false, contacts: ["Ana Admin"],
  types: [
    { code: "olx", label: "OLX", description: null, durations: [], available: true, enabled: true, remaining: null, agencyTotal: null, agencyUsed: 6 },
    { code: "bump", label: "Reactualizare", description: null, durations: [], available: true, enabled: true, remaining: 6, agencyTotal: 10, agencyUsed: 4 },
    { code: "top", label: "Top", description: null, durations: [7, 14], available: true, enabled: false, remaining: null, agencyTotal: null, agencyUsed: 0 },
  ],
  agents: [
    { userId: "admin", name: "Ana Admin", isAdmin: true, cells: { olx: { amount: null, used: 1 }, bump: { amount: null, used: 0 }, top: { amount: null, used: 0 } } },
    { userId: "bogdan", name: "Bogdan Agent", isAdmin: false, cells: { olx: { amount: null, used: 5 }, bump: { amount: 5, used: 4 }, top: { amount: null, used: 0 } } },
  ],
};

async function render(view: Record<string, unknown> = base) {
  const fns = await import("@/lib/portals/storia/promotions.functions");
  vi.mocked(fns.getStoriaPromotionSettings).mockResolvedValue(view as never);
  vi.mocked(fns.saveStoriaPromotionSettings).mockResolvedValue({ ok: true } as never);
  vi.mocked(fns.resetStoriaPromotionUsage).mockResolvedValue({ ok: true } as never);
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["storia-promotion-settings", "self"], view);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(<QueryClientProvider client={client!}><StoriaPromotionSettingsCard /></QueryClientProvider>));
  return { container, fns };
}
const type = (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => { setter.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
};
const field = (label: string) => document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
const button = (text: string) => Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.trim() === text)!;
const click = async (el: Element) => { await act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); await Promise.resolve(); }); };

describe("StoriaPromotionSettingsCard", () => {
  it("fără număr scris arată „Nelimitat”, spus în clar lângă câmp; cu număr arată folosite și rămase", async () => {
    const { container } = await render();
    expect(field("Total pe agenție – OLX").value).toBe("");
    expect(field("Total pe agenție – OLX").placeholder).toBe("Nelimitat");
    expect(container.querySelector('[data-agency-usage="olx"]')!.textContent).toBe("Fără număr scris înseamnă Nelimitat. Folosite: 6 · Rămase: Nelimitat");
    expect(container.querySelector('[data-agency-usage="bump"]')!.textContent).toBe("Folosite: 4 · Rămase: 6");
    expect(field("Bogdan Agent – OLX").placeholder).toBe("Nelimitat");
    expect(container.querySelector('[data-agent-usage="bogdan:olx"]')!.textContent).toBe("Folosite: 5 · Rămase: Nelimitat");
    expect(container.querySelector('[data-agent-usage="bogdan:bump"]')!.textContent).toBe("Folosite: 4 · Rămase: 1");
    expect(container.textContent).toContain("Fără număr scris înseamnă Nelimitat. 0 înseamnă că agentul nu poate folosi acest tip.");
    // Tipul nepermis nu are numere; administratorul nu are câmp propriu.
    expect(field("Bogdan Agent – Top")).toBeNull();
    expect(field("Ana Admin – OLX")).toBeNull();
    expect(container.textContent).toContain("Administratorul respectă numai totalul agenției.");
    // Comutatorul arată starea salvată: oprit.
    expect(container.querySelector('[aria-label="Agenții pot promova din Habitoo"]')!.getAttribute("aria-checked")).toBe("false");
  });
  it("salvează numai ce s-a schimbat; câmpul golit se trimite ca nelimitat și comutatorul rămâne cum era", async () => {
    const { fns } = await render();
    expect(button("Salvează setările de promovare").disabled).toBe(true);
    type(field("Bogdan Agent – Reactualizare"), "");
    type(field("Bogdan Agent – OLX"), "12");
    type(field("Total pe agenție – OLX"), "40");
    expect(document.querySelector('[data-agent-usage="bogdan:olx"]')!.textContent).toBe("Folosite: 5 · Rămase: 7");
    await click(button("Salvează setările de promovare"));
    expect(fns.saveStoriaPromotionSettings).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fns.saveStoriaPromotionSettings).mock.calls[0]![0]).toEqual({ data: {
      agentsCanPromote: false, types: [{ code: "olx", enabled: true, agencyTotal: 40 }],
      allocations: [{ userId: "bogdan", code: "bump", amount: null }, { userId: "bogdan", code: "olx", amount: 12 }],
    } });
  });
  it("resetarea cere confirmare și spune ce se întâmplă cu totalul agenției", async () => {
    const { fns } = await render();
    const row = document.querySelector('[data-agent-usage="bogdan:bump"]')!.parentElement!;
    await click(Array.from(row.querySelectorAll("button")).find((b) => b.textContent === "Resetează")!);
    expect(fns.resetStoriaPromotionUsage).not.toHaveBeenCalled();
    const dialog = document.querySelector('[role="alertdialog"]')!;
    expect(dialog.textContent).toContain("Bogdan Agent a folosit 4 promovări Reactualizare. După resetare are din nou toate cele 5 alocate.");
    expect(dialog.textContent).toContain("Promovările folosite din totalul agenției scad de la 4 la 0 din 10: agenția va mai avea 10 disponibile.");
    expect(dialog.textContent).toContain("Promovările deja trimise la Storia rămân active și plătite");
    await click(Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "Resetează")!);
    expect(fns.resetStoriaPromotionUsage).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fns.resetStoriaPromotionUsage).mock.calls[0]![0]).toEqual({ data: { userId: "bogdan", code: "bump" } });
  });
  it("fără cont de dezvoltator sau fără dreptul de promovare spune ce lipsește și nu arată setările", async () => {
    const { container } = await render({ ...base, connected: false });
    expect(container.textContent).toContain("Agenția nu are un cont de dezvoltator Storia conectat.");
    expect(container.querySelector('[aria-label="Agenții pot promova din Habitoo"]')).toBeNull();
    expect(container.querySelectorAll("input, button").length).toBe(0);
    act(() => root!.unmount()); root = null; document.body.innerHTML = "";
    const second = await render({ ...base, hasPromotionRight: false });
    expect(second.container.textContent).toContain("Contul de dezvoltator Storia nu are dreptul de promovare. Reconectează-l din Integrări.");
    expect(second.container.querySelectorAll("input, button").length).toBe(0);
  });
  it("agentul nu vede setările", async () => {
    const { container } = await render({ ...base, canManage: false, agents: [] });
    expect(container.textContent).toBe("");
  });
});
