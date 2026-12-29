// @vitest-environment jsdom
// PR2 — promovările din fișa ansamblului: starea pe anunț, pasul de verificare, dublu clic, progres și oprire. Date inventate.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DevelopmentPromotions } from "./DevelopmentPromotions";
import type { StoriaPromotionUnitView } from "@/lib/portals/storia/promotions-view";

vi.mock("@tanstack/react-start", async (original) => ({ ...await original<typeof import("@tanstack/react-start")>(), useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/portals/storia/promotions.functions", () => ({
  getStoriaPromotionSettings: vi.fn(), listStoriaPromotionUnits: vi.fn(), previewStoriaPromotion: vi.fn(), startStoriaPromotion: vi.fn(),
  stopStoriaPromotion: vi.fn(), getStoriaPromotionRequest: vi.fn(),
}));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() } }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | null = null, client: QueryClient | null = null;
afterEach(() => { if (root) act(() => root!.unmount()); root = null; client?.clear(); client = null; document.body.innerHTML = ""; vi.clearAllMocks(); });

const unit = (n: number, extra: Partial<StoriaPromotionUnitView> = {}): StoriaPromotionUnitView => ({
  unitId: `u${n}`, propertyId: `p${n}`, reference: `HB-${1000 + n}`, title: `Apartament inventat ${n}`, transaction: "sale", published: true, publicUrl: null,
  blockedReason: null, promotions: [], olxExpired: false, ...extra,
});
const UNITS = [
  ...Array.from({ length: 12 }, (_, i) => unit(i + 1)),
  unit(1, { unitId: "u1r", transaction: "rent" }),
  unit(13, { olxExpired: true, promotions: [{ code: "olx", label: "OLX", state: "expired", stateLabel: "Expirată", expiresAt: "2026-12-01T10:00:00.000Z", olxUrl: null, message: null }] }),
  unit(14, { promotions: [{ code: "top", label: "Top", state: "active", stateLabel: "Activă", expiresAt: "2027-01-15T10:00:00.000Z", olxUrl: null, message: null },
    { code: "bump", label: "Reactualizare", state: "error", stateLabel: "Eroare", expiresAt: null, olxUrl: null, message: "Storia a refuzat promovarea (HTTP 422): motiv inventat" }] }),
  unit(15, { published: false, blockedReason: "Anunțul nu este încă publicat pe Storia. Se poate promova după ce Storia confirmă publicarea." }),
];
const admin = {
  organizationId: "org", canManage: true, connected: true, hasPromotionRight: true, agentsCanPromote: false, typesFetchedAt: null, typesStale: false, contacts: ["Ana Admin"], agents: [],
  types: [
    { code: "bump", label: "Reactualizare", description: null, durations: [], available: true, enabled: true, remaining: null, agencyTotal: null, agencyUsed: 0 },
    { code: "top", label: "Top", description: null, durations: [7, 14], available: true, enabled: true, remaining: 0, agencyTotal: 5, agencyUsed: 5 },
  ],
};
const progress = (over: Record<string, unknown> = {}) => ({
  requestId: "r1", code: "bump", label: "Reactualizare", durationDays: null, status: "running", stopReason: null, createdAt: "2026-12-29T10:00:00.000Z", finishedAt: null,
  total: 12, waiting: 6, requested: 5, active: 0, failed: 1, notSent: 0, skipped: [],
  items: [{ unitId: "u3", propertyId: "p3", state: "error", sent: true, message: "Storia a refuzat promovarea (HTTP 422): motiv inventat" }], ...over,
});

async function render(view: Record<string, unknown> = admin, units = UNITS) {
  const fns = await import("@/lib/portals/storia/promotions.functions");
  vi.mocked(fns.getStoriaPromotionSettings).mockResolvedValue(view as never);
  vi.mocked(fns.listStoriaPromotionUnits).mockResolvedValue({ agentOnly: !view["canManage"], units } as never);
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["storia-promotion-settings", "org"], view);
  client.setQueryData(["storia-promotion-units", "dev"], { agentOnly: !view["canManage"], units });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(<QueryClientProvider client={client!}><DevelopmentPromotions developmentId="dev" organizationId="org" /></QueryClientProvider>));
  return { container, fns };
}
const buttons = (text: string) => Array.from(document.querySelectorAll("button")).filter((b) => b.textContent?.trim() === text);
const buttonLike = (start: string) => Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.trim().startsWith(start))!;
const click = async (el: Element) => { await act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); await Promise.resolve(); await Promise.resolve(); }); };
const flush = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const dialog = () => document.querySelector('[role="dialog"]')!;
const preview = (over: Record<string, unknown> = {}) => ({ code: "bump", label: "Reactualizare", durationDays: null, total: 12, skipped: [], blocked: null, remainingBefore: 20, remainingAfter: 8, ...over });

describe("DevelopmentPromotions: anunțurile", () => {
  it("arată promovarea activă cu expirarea, ultima eroare și motivul pentru care un anunț nepublicat nu se poate promova", async () => {
    const { container } = await render();
    const row = (id: string) => container.querySelector(`[data-unit="${id}"]`)!;
    expect(row("u14").textContent).toContain("TopActivăexpiră la");
    expect(row("u14").textContent).toContain("Ultima eroare: Storia a refuzat promovarea (HTTP 422): motiv inventat");
    expect(row("u13").textContent).toContain("OLXExpirată");
    expect(row("u15").querySelector("[data-unit-blocked]")!.textContent).toBe("Anunțul nu este încă publicat pe Storia. Se poate promova după ce Storia confirmă publicarea.");
    expect(Array.from(row("u15").querySelectorAll("button")).some((b) => b.textContent === "Promovează")).toBe(false);
    expect(row("u15").querySelector('[role="checkbox"]')!.hasAttribute("disabled")).toBe(true);
    // Vânzarea și închirierea aceluiași apartament sunt două rânduri.
    expect(row("u1").textContent).toContain("Vânzare");
    expect(row("u1r").textContent).toContain("Închiriere");
    expect(buttons("Promovează").length).toBe(15);
  });
  it("„OLX expirat” alege numai anunțurile cu OLX expirat", async () => {
    await render();
    await click(buttonLike("OLX expirat"));
    expect(buttonLike("OLX expirat").textContent).toBe("OLX expirat (1)");
    expect(buttonLike("Promovează selectate").textContent).toBe("Promovează selectate (1)");
    expect(document.querySelector('[data-unit="u13"] [role="checkbox"]')!.getAttribute("aria-checked")).toBe("true");
    expect(document.querySelector('[data-unit="u2"] [role="checkbox"]')!.getAttribute("aria-checked")).toBe("false");
  });
  it("lipsa dreptului de promovare: spune ce lipsește și nu oferă nicio promovare", async () => {
    const { container } = await render({ ...admin, hasPromotionRight: false });
    expect(container.querySelector("[data-promotion-block]")!.textContent).toBe("Contul de dezvoltator Storia nu are dreptul de promovare. Reconectează-l din Integrări.");
    expect(buttons("Promovează").length).toBe(0);
    expect(buttonLike("Promovează selectate")).toBeUndefined();
  });
  it("agentul vede motivul și cui să se adreseze când promovarea este oprită sau nu are niciun tip alocat", async () => {
    const off = await render({ ...admin, canManage: false, agentsCanPromote: false });
    expect(off.container.querySelector("[data-promotion-block]")!.textContent).toBe("Promovarea din Habitoo nu este pornită pentru agenți. Adresează-te administratorului agenției: Ana Admin.");
    expect(buttons("Promovează").length).toBe(0);
    act(() => root!.unmount()); root = null; document.body.innerHTML = "";
    const none = await render({ ...admin, canManage: false, agentsCanPromote: true, types: [] });
    expect(none.container.querySelector("[data-promotion-block]")!.textContent).toBe("Nu ai niciun tip de promovare alocat. Adresează-te administratorului agenției: Ana Admin.");
  });
});

describe("DevelopmentPromotions: verificarea și pornirea", () => {
  const toCheck = async (fns: typeof import("@/lib/portals/storia/promotions.functions"), result = preview()) => {
    vi.mocked(fns.previewStoriaPromotion).mockResolvedValue(result as never);
    await click(buttonLike("Selectează toate publicate"));
    await click(buttonLike("Promovează selectate"));
    await click(dialog().querySelector('input[aria-label="Reactualizare"]')!);
    await click(buttonLike("Continuă la verificare"));
    await flush();
  };
  it("numărul epuizat se vede la alegerea tipului, cu motivul", async () => {
    await render();
    await click(buttons("Promovează")[0]!);
    const top = dialog().querySelector<HTMLInputElement>('input[aria-label="Top"]')!;
    expect(top.disabled).toBe(true);
    expect(top.closest("label")!.textContent).toContain("Agenția a folosit toate promovările Top.");
    expect(dialog().querySelector<HTMLInputElement>('input[aria-label="Reactualizare"]')!.closest("label")!.textContent).toContain("Rămase: Nelimitat");
  });
  it("pasul de verificare arată câte se promovează, care se sar și de ce, câte rămân și textul despre plată", async () => {
    const { fns } = await render();
    await toCheck(fns, preview({ total: 12, remainingAfter: 8, skipped: [
      { unitId: "u13", reason: "Promovarea este deja activă sau în așteptare pe această unitate." },
      { unitId: "u14", reason: "Promovarea este deja activă sau în așteptare pe această unitate." },
    ] }));
    // Verificarea primește toate anunțurile alese, inclusiv cele două ale aceluiași apartament.
    const sent = vi.mocked(fns.previewStoriaPromotion).mock.calls[0]![0] as { data: { unitIds: string[]; code: string } };
    expect(sent.data.unitIds).toHaveLength(15);
    expect(sent.data.unitIds).toEqual(expect.arrayContaining(["u1", "u1r"]));
    expect(sent.data.unitIds).not.toContain("u15");
    const d = dialog();
    expect(d.querySelector("[data-check-total]")!.textContent).toBe("12 anunțuri");
    expect(d.querySelector("[data-check-skipped]")!.textContent).toBe("2 anunțuri");
    expect(d.querySelector("[data-check-remaining]")!.textContent).toBe("8");
    expect(d.textContent).toContain("Promovarea este deja activă sau în așteptare pe această unitate. (2)");
    expect(d.textContent).toContain("HB-1013 · Vânzare, HB-1014 · Vânzare");
    expect(d.textContent).toContain("Promovările se plătesc din contul Storia al agenției. Storia nu trimite prețul către Habitoo.");
    expect(d.textContent).toContain("Ce s-a trimis deja la Storia nu se mai poate anula.");
    expect(d.textContent).not.toMatch(/€|lei|RON|EUR/);
    expect(buttonLike("Promovează 12").textContent).toBe("Promovează 12 anunțuri – Reactualizare");
    expect(fns.startStoriaPromotion).not.toHaveBeenCalled();
  });
  it("dublu clic pe butonul de pornire pornește o singură dată, cu aceeași cheie", async () => {
    const { fns } = await render();
    let release: (v: unknown) => void = () => {};
    vi.mocked(fns.startStoriaPromotion).mockImplementation((() => new Promise((r) => { release = r; })) as never);
    vi.mocked(fns.getStoriaPromotionRequest).mockResolvedValue(progress() as never);
    await toCheck(fns);
    const go = buttonLike("Promovează 12");
    await click(go); await click(go);
    expect(fns.startStoriaPromotion).toHaveBeenCalledTimes(1);
    const sent = vi.mocked(fns.startStoriaPromotion).mock.calls[0]![0] as { data: { unitIds: string[]; code: string; key: string } };
    expect(sent.data).toMatchObject({ code: "bump", organizationId: "org" });
    expect(sent.data.unitIds).toHaveLength(15);
    expect(sent.data.key.length).toBeGreaterThanOrEqual(8);
    await act(async () => { release({ requestId: "r1", duplicate: false, total: 12, status: "queued", skipped: [] }); await Promise.resolve(); });
    await flush();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.querySelector("[data-promotion-progress]")).not.toBeNull();
  });
  it("un motiv de refuz sau zero anunțuri blochează butonul de pornire", async () => {
    const { fns } = await render();
    await toCheck(fns, preview({ total: 12, blocked: "Agenția mai are 3 promovări Reactualizare disponibile, iar cererea are 12 unități. Nu s-a trimis nimic." }));
    expect(dialog().querySelector('[role="alert"]')!.textContent).toBe("Agenția mai are 3 promovări Reactualizare disponibile, iar cererea are 12 unități. Nu s-a trimis nimic.");
    const go = buttonLike("Promovează 12");
    expect(go.disabled).toBe(true);
    await click(go);
    expect(fns.startStoriaPromotion).not.toHaveBeenCalled();
  });
});

describe("DevelopmentPromotions: progresul", () => {
  const withRequest = async (state: Record<string, unknown>) => {
    const out = await render();
    vi.mocked(out.fns.getStoriaPromotionRequest).mockResolvedValue(state as never);
    act(() => { client!.setQueryData(["storia-promotion-request", "r1"], state); client!.setQueryData(["storia-promotion-active", "dev"], "r1"); });
    await flush();
    return out;
  };
  it("arată câte au reușit, câte au eșuat și de ce; „Oprește” oprește cele nepornite și spune că restul nu se pot anula", async () => {
    const { fns } = await withRequest(progress());
    vi.mocked(fns.stopStoriaPromotion).mockResolvedValue({ requestId: "r1", status: "stopped", cancelled: 6 } as never);
    const panel = document.querySelector("[data-promotion-progress]")!;
    expect(panel.textContent).toContain("Reactualizare: Se trimit promovările: 6 din 12.");
    expect(panel.querySelector("[data-progress-ok]")!.textContent).toBe("5");
    expect(panel.querySelector("[data-progress-failed]")!.textContent).toBe("1");
    expect(panel.querySelector("[data-progress-waiting]")!.textContent).toBe("6");
    expect(panel.textContent).toContain("Storia a refuzat promovarea (HTTP 422): motiv inventat (1)");
    expect(panel.textContent).toContain("HB-1003 · Vânzare");
    expect(panel.textContent).toContain("Se opresc numai anunțurile nepornite. Ce s-a trimis deja la Storia nu se mai poate anula.");
    const stop = buttons("Oprește")[0]!;
    await click(stop); await click(stop);
    expect(fns.stopStoriaPromotion).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fns.stopStoriaPromotion).mock.calls[0]![0]).toEqual({ data: { requestId: "r1" } });
  });
  it("după oprire arată ce nu s-a mai trimis și nu mai oferă „Oprește”", async () => {
    await withRequest(progress({ status: "stopped", stopReason: "Oprită de utilizator.", finishedAt: "2026-12-29T10:05:00.000Z", waiting: 0, notSent: 6,
      items: [{ unitId: "u3", propertyId: "p3", state: "error", sent: true, message: "Storia a refuzat promovarea (HTTP 422): motiv inventat" },
        { unitId: "u8", propertyId: "p8", state: null, sent: false, message: "Oprită înainte de trimitere." }] }));
    const panel = document.querySelector("[data-promotion-progress]")!;
    expect(panel.textContent).toContain("Promovarea a fost oprită.");
    expect(panel.querySelector("[data-progress-not-sent]")!.textContent).toBe("6");
    expect(panel.textContent).toContain("Oprită înainte de trimitere. (1)");
    expect(buttons("Oprește").length).toBe(0);
    expect(buttons("Închide").length).toBe(1);
  });
});
