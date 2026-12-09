// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FloorPlanItem } from "@/lib/ai/media/floor-plan";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const fns = vi.hoisted(() => ({
  list: vi.fn(), read: vi.fn(), start: vi.fn(), remove: vi.fn(), credits: vi.fn(),
  upload: vi.fn(), copy: vi.fn(), cost: vi.fn(),
}));
vi.mock("@tanstack/react-start", async original => ({ ...await original<typeof import("@tanstack/react-start")>(), useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/ai/media/floor-plan.functions", () => ({ listFloorPlans3d: fns.list, getFloorPlan3d: fns.read, startFloorPlan3d: fns.start, deleteFloorPlan3d: fns.remove }));
vi.mock("@/lib/ai/credits/credits.functions", () => ({ getMyAiCredits: fns.credits }));
vi.mock("@/lib/ai/media/floor-plan-client", async original => ({ ...await original<typeof import("@/lib/ai/media/floor-plan-client")>(), uploadFloorPlanSketch: fns.upload, copyFloorPlanSketch: fns.copy, readFloorPlanCost: fns.cost }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/use-session", () => ({ useCurrentUser: () => ({ data: { userId: "user-1", organization: { id: "org-1" } } }) }));

import { FLOOR_PLAN_NOTE, FloorPlannerPanel } from "./FloorPlannerPanel";

const plan = (over: Partial<FloorPlanItem> = {}): FloorPlanItem => ({
  id: "plan-1", status: "succeeded", model: "g", error: null, createdAt: "2026-12-09T10:00:00Z", createdByMe: true,
  outputUrl: "https://storage.test/plan-1.png?token=a", sourceUrl: "https://storage.test/schita-1.jpg?token=b", ...over,
});
let items: FloorPlanItem[];
let host: HTMLDivElement, root: Root;

beforeEach(() => {
  vi.clearAllMocks();
  items = [];
  fns.list.mockImplementation(async () => ({ items }));
  fns.credits.mockResolvedValue({ used: 120, limit: 300, plan: "basic", bonus: 0, monthStart: "2026-12-01", resetOn: "2027-01-01", byAction: {} });
  fns.cost.mockResolvedValue(20);
  fns.upload.mockResolvedValue("org-1/user-1/schita-noua.jpg");
  fns.copy.mockResolvedValue("org-1/user-1/schita-copie.jpg");
  URL.createObjectURL = vi.fn(() => "blob:previzualizare");
  URL.revokeObjectURL = vi.fn();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
async function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { root.render(<QueryClientProvider client={client}><FloorPlannerPanel /></QueryClientProvider>); });
  await settle();
}
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find(b => b.textContent?.trim().startsWith(label));
const generateButton = () => button("Generează planul 3D")!;
const image = (alt: string) => host.querySelector<HTMLImageElement>(`img[alt="${alt}"]`);
async function pick(file: File) {
  const input = host.querySelector<HTMLInputElement>('input[aria-label="Alege schița"]')!;
  Object.defineProperty(input, "files", { configurable: true, value: [file] });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
}
const jpg = (bytes = 1000) => new File([new Uint8Array(bytes)], "releveu.jpg", { type: "image/jpeg" });
const click = async (element: HTMLElement) => { await act(async () => { element.click(); }); await settle(); };

describe("pagina Floor Planner", () => {
  it("butonul de generare arată costul și creditele rămase din server și e inactiv fără schiță", async () => {
    await show();
    expect(generateButton().textContent).toContain("Generează planul 3D · 20 credite");
    expect(host.querySelector('[data-testid="floor-plan-credits"]')?.textContent).toBe("Credite AI rămase luna aceasta: 180");
    expect(generateButton().disabled).toBe(true);
    await pick(jpg());
    expect(image("Previzualizarea schiței alese")?.getAttribute("src")).toBe("blob:previzualizare");
    expect(generateButton().disabled).toBe(false);
    // Costul vine din setări, nu este scris în pagină.
    fns.cost.mockResolvedValue(35);
    act(() => root.unmount()); root = createRoot(host);
    await show();
    expect(generateButton().textContent).toContain("· 35 credite");
  });

  it.each([
    ["de alt tip", new File(["%PDF"], "act.pdf", { type: "application/pdf" }), "Schița trebuie să fie o imagine JPG, PNG sau WebP."],
    ["peste 10 MB", Object.defineProperty(new File(["x"], "mare.png", { type: "image/png" }), "size", { value: 10 * 1024 * 1024 + 1 }), "Schița depășește 10 MB. Încarcă un fișier mai mic."],
  ])("un fișier %s e refuzat în browser, cu mesaj", async (_label, file, message) => {
    await show();
    await pick(file);
    expect(host.querySelector('[data-testid="floor-plan-file-error"]')?.textContent).toBe(message);
    expect(generateButton().disabled).toBe(true);
    expect(image("Previzualizarea schiței alese")).toBeNull();
    expect(fns.upload).not.toHaveBeenCalled();
    expect(fns.start).not.toHaveBeenCalled();
  });

  it("în timpul generării butonul e inactiv și apare starea; după reușită se văd schița, planul și nota", async () => {
    let finish!: (value: unknown) => void;
    fns.start.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    await show();
    await pick(jpg());
    await click(generateButton());
    expect(fns.upload).toHaveBeenCalledTimes(1);
    expect(fns.upload.mock.calls[0]![1]).toEqual({ organizationId: "org-1", userId: "user-1" });
    expect(fns.start).toHaveBeenCalledWith({ data: { sourcePath: "org-1/user-1/schita-noua.jpg" } });
    expect(generateButton().disabled).toBe(true);
    const generating = host.querySelector('[data-testid="floor-plan-generating"]')!;
    expect(generating.textContent).toContain("Se generează planul…");
    expect(generating.textContent).toContain("până la două minute");
    expect(host.textContent).not.toContain(FLOOR_PLAN_NOTE);

    items = [plan({ id: "plan-nou" })];
    await act(async () => { finish({ ok: true, item: items[0] }); });
    await settle();
    expect(host.querySelector('[data-testid="floor-plan-generating"]')).toBeNull();
    expect(image("Schița încărcată")?.getAttribute("src")).toBe("https://storage.test/schita-1.jpg?token=b");
    expect(image("Planul 3D generat")?.getAttribute("src")).toBe("https://storage.test/plan-1.png?token=a");
    expect(FLOOR_PLAN_NOTE).toBe("Plan 3D orientativ, generat de AI din schiță. Verifică-l cu schița înainte de a-l folosi.");
    expect(host.querySelector('[data-testid="floor-plan-result"]')?.textContent).toContain(FLOOR_PLAN_NOTE);
    const download = [...host.querySelectorAll<HTMLAnchorElement>("a")].find(a => a.textContent?.includes("Descarcă"))!;
    expect(download.href).toContain("download=plan-3d-2026-12-09.png");
    expect(generateButton().disabled).toBe(true); // schița folosită a fost eliberată
  });

  it("o generare proprie rămasă în lucru ține butonul inactiv", async () => {
    items = [plan({ status: "running", outputUrl: null })];
    await show();
    await pick(jpg());
    expect(generateButton().disabled).toBe(true);
    expect(host.querySelector('[data-testid="floor-plan-result"]')?.textContent).toContain("Se generează planul…");
  });

  it("„Regenerează” pornește o generare nouă din aceeași schiță, copiată într-un fișier nou", async () => {
    items = [plan()];
    fns.start.mockResolvedValue({ ok: true, item: plan({ id: "plan-2" }) });
    await show();
    const regenerate = button("Regenerează")!;
    expect(regenerate.textContent).toContain("· 20 credite");
    await click(regenerate);
    expect(fns.copy).toHaveBeenCalledWith("https://storage.test/schita-1.jpg?token=b", { organizationId: "org-1", userId: "user-1" });
    expect(fns.upload).not.toHaveBeenCalled();
    expect(fns.start).toHaveBeenCalledTimes(1);
    expect(fns.start).toHaveBeenCalledWith({ data: { sourcePath: "org-1/user-1/schita-copie.jpg" } });
  });

  it("„Șterge” apare doar la planurile utilizatorului curent", async () => {
    items = [plan({ id: "al-meu", createdAt: "2026-12-09T12:00:00Z" }), plan({ id: "al-colegului", createdByMe: false, createdAt: "2026-12-08T12:00:00Z" })];
    fns.remove.mockResolvedValue({ ok: true });
    await show();
    expect(button("Șterge")).toBeDefined();
    const history = [...host.querySelectorAll<HTMLButtonElement>('[data-testid="floor-plan-history"] button')];
    expect(history).toHaveLength(2);
    await click(history[1]!);
    expect(button("Șterge")).toBeUndefined();
    expect(button("Regenerează")).toBeDefined();
    await click(history[0]!);
    await click(button("Șterge")!);
    expect(fns.remove).not.toHaveBeenCalled(); // întâi confirmarea
    await click(button("Șterge planul")!);
    expect(fns.remove).toHaveBeenCalledWith({ data: { id: "al-meu" } });
  });

  it("istoricul arată starea și mesajul de eroare, iar click-ul deschide planul", async () => {
    items = [plan({ id: "a" }), plan({ id: "b", status: "failed", outputUrl: null, error: "Gemini nu a returnat planul 3D." }), plan({ id: "c", status: "running", outputUrl: null, createdByMe: false })];
    await show();
    const history = host.querySelector('[data-testid="floor-plan-history"]')!;
    for (const text of ["Reușit", "Eșuat", "În lucru", "Gemini nu a returnat planul 3D."]) expect(history.textContent).toContain(text);
    await click(history.querySelectorAll<HTMLButtonElement>("button")[1]!);
    const result = host.querySelector('[data-testid="floor-plan-result"]')!;
    expect(result.textContent).toContain("Gemini nu a returnat planul 3D.");
    expect(result.textContent).not.toContain(FLOOR_PLAN_NOTE);
  });

  it.each([
    "Floor Planner nu este activată pentru agenția ta. Contactează administratorul platformei.",
    "Ai folosit creditele AI incluse luna aceasta (290/300). Se resetează pe 1 ianuarie. Administratorul agenției poate solicita credite suplimentare.",
    "Schița trebuie să fie o imagine JPG, PNG sau WebP.",
    "Gemini nu a returnat planul 3D. Încearcă din nou cu o schiță mai clară.",
  ])("o eroare de la server apare pe pagină cu textul ei: %s", async (message) => {
    fns.start.mockResolvedValue({ ok: false, message });
    await show();
    await pick(jpg());
    await click(generateButton());
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(message);
    expect(generateButton().disabled).toBe(false); // schița rămâne aleasă pentru o nouă încercare
  });
});
