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
