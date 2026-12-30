// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const fns = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(), test: vi.fn() }));
vi.mock("@tanstack/react-start", async original => ({ ...await original<typeof import("@tanstack/react-start")>(), useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/ai/models.functions", () => ({ getAiModelSettings: fns.load, saveAiModelSettings: fns.save, testAiModel: fns.test }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { AiModelSettingsCard } from "./AiModelSettingsCard";

const empty = { fast: "", standard: "", fallback: "", image: "", video: "", voice: "", floor_plan: "" };
const view = (quotaRefusals: Record<string, unknown>) => ({
  saved: empty,
  defaults: { ...empty, image: "gemini-2.5-flash-image", floor_plan: "gemini-3-pro-image" },
  falConfigured: true, geminiConfigured: true, mistralConfigured: true, quotaRefusals,
});
let host: HTMLDivElement, root: Root;
beforeEach(() => { vi.clearAllMocks(); host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });
async function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { root.render(<QueryClientProvider client={client}><AiModelSettingsCard /></QueryClientProvider>); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
}
const field = (slot: string) => host.querySelector(`#ai-model-${slot}`)!.closest(".space-y-1")!;
const notes = () => [...host.querySelectorAll('[data-testid="ai-model-quota-refusal"]')];

it("arată ultimul refuz de cotă sub câmpul modelului: data, metrica și limita", async () => {
  fns.load.mockResolvedValue(view({ floor_plan: { at: "2026-12-09T21:31:51Z", metric: "generativelanguage.googleapis.com/generate_content_free_tier_requests", limit: 0 } }));
  await show();
  expect(notes()).toHaveLength(1);
  const note = field("floor_plan").querySelector('[data-testid="ai-model-quota-refusal"]')!;
  expect(field("floor_plan").querySelector("label")?.textContent).toBe("Floor Planner (Gemini)");
  expect(note.textContent).toContain("Ultimul refuz de cotă: 9 dec. 2026, 23:31");
  expect(note.textContent).toContain("metrica generativelanguage.googleapis.com/generate_content_free_tier_requests");
  expect(note.textContent).toContain("limita 0");
  expect(field("image").querySelector('[data-testid="ai-model-quota-refusal"]')).toBeNull();
});

it("arată refuzul și sub modelul de imagini, separat de Floor Planner", async () => {
  fns.load.mockResolvedValue(view({
    image: { at: "2026-12-08T08:00:00Z", metric: "generativelanguage.googleapis.com/generate_requests_per_model", limit: 10 },
    floor_plan: { at: "2026-12-09T21:31:51Z", metric: null, limit: null },
  }));
  await show();
  expect(field("image").querySelector("label")?.textContent).toBe("Model imagini (Gemini)");
  expect(field("image").querySelector('[data-testid="ai-model-quota-refusal"]')?.textContent).toContain("limita 10");
  expect(field("floor_plan").querySelector('[data-testid="ai-model-quota-refusal"]')?.textContent).toContain("metrica necunoscută · limita necunoscută");
  for (const slot of ["fast", "standard", "fallback", "video", "voice"]) expect(field(slot).querySelector('[data-testid="ai-model-quota-refusal"]'), slot).toBeNull();
});

it("fără niciun refuz nu arată nimic", async () => {
  fns.load.mockResolvedValue(view({}));
  await show();
  expect(host.querySelector("#ai-model-floor_plan")).not.toBeNull();
  expect(notes()).toHaveLength(0);
  expect(host.textContent).not.toContain("refuz de cotă");
});

/* MU1 — furnizorul de text: Gemini sau Muse. */
const text = (over: Record<string, unknown> = {}) => ({
  provider: "gemini", museModel: "", museDefault: "muse-spark-1.3", museModels: ["muse-spark-1.3", "muse-spark-1.2", "muse-ember-1.1"],
  museConfigured: false, museTestedModel: null, museTestedAt: null, ...over,
});
const radio = (name: string) => [...host.querySelectorAll<HTMLButtonElement>('[data-testid="ai-text-provider"] [role="radio"]')].find((b) => b.textContent === name)!;
const click = async (el: Element) => { await act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };

it("fără cheie, Muse nu se poate alege; cardul spune că actele și contractele rămân pe Gemini", async () => {
  fns.load.mockResolvedValue({ ...view({}), text: text() });
  await show();
  expect(radio("Gemini").getAttribute("aria-checked")).toBe("true");
  expect(radio("Muse").disabled).toBe(true);
  const box = host.querySelector('[data-testid="ai-text-provider"]')!;
  expect(box.textContent).toContain("Cheia Muse · neconfigurată");
  expect(box.querySelector('[data-testid="ai-muse-blocked"]')?.textContent).toContain("Cheia Meta Model API nu este configurată.");
  expect(box.textContent).toContain("Actele de identitate și contractele rămân întotdeauna pe Gemini");
});

it("cu cheie, Muse se poate alege numai după un test reușit al modelului; salvarea trimite alegerea", async () => {
  fns.load.mockResolvedValue({ ...view({}), text: text({ museConfigured: true }) });
  fns.test.mockResolvedValue({ ok: true, message: "OK · muse-spark-1.3" });
  fns.save.mockResolvedValue({ ok: true });
  await show();
  expect(radio("Muse").disabled).toBe(true);
  expect(host.querySelector('[data-testid="ai-muse-blocked"]')?.textContent).toContain("Testează întâi modelul „muse-spark-1.3”.");
  fns.load.mockResolvedValue({ ...view({}), text: text({ museConfigured: true, museTestedModel: "muse-spark-1.3", museTestedAt: "2026-12-30T19:00:00Z" }) });
  await click(host.querySelector("#ai-model-muse")!.parentElement!.querySelector("button")!);
  expect(fns.test).toHaveBeenCalledWith({ data: { slot: "muse", model: "" } });
  expect(radio("Muse").disabled).toBe(false);
  await click(radio("Muse"));
  await click([...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Salvează modelele"))!);
  expect(fns.save.mock.calls[0]![0]).toEqual({ data: { ...empty, textProvider: "muse", museModel: "" } });
});

it("un model „contributor” scris în câmp ține Muse blocat, cu motivul afișat", async () => {
  fns.load.mockResolvedValue({ ...view({}), text: text({ museConfigured: true, museModel: "muse-spark-1.3-contributor", museTestedModel: "muse-spark-1.3-contributor" }) });
  await show();
  expect(radio("Muse").disabled).toBe(true);
  expect(host.querySelector('[data-testid="ai-muse-blocked"]')?.textContent).toContain("nivelul Contributor");
});


/* MU3 — starea lui Muse când Meta refuză cheia sau se termină creditul. */
it("arată motivul refuzului și pauza în curs; fără refuzuri nu arată nimic", async () => {
  fns.load.mockResolvedValue({ ...view({}), text: text({ provider: "muse", museConfigured: true, museTestedModel: "muse-spark-1.3", museHealth: { refusals: 3, reason: "S-a terminat creditul la Meta", pausedUntil: new Date(Date.now() + 10 * 60_000).toISOString(), lastRefusedAt: new Date().toISOString() } }) });
  await show();
  const note = host.querySelector('[data-testid="ai-muse-health"]')?.textContent ?? "";
  expect(note).toContain("S-a terminat creditul la Meta. Cererile merg direct la Gemini până la");
  expect(note).toContain("Setarea salvată nu s-a schimbat.");
  expect(radio("Muse").getAttribute("aria-checked")).toBe("true");
});
it("fără refuzuri, cardul nu arată nicio stare a lui Muse", async () => {
  fns.load.mockResolvedValue({ ...view({}), text: text({ provider: "muse", museConfigured: true, museTestedModel: "muse-spark-1.3", museHealth: null }) });
  await show();
  expect(host.querySelector('[data-testid="ai-muse-health"]')).toBeNull();
});
