// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomezzPromotionsPanel } from "./HomezzPromotionsPanel";
import { getHomezzPromotions, promoteHomezzListing, stopHomezzListingPromotion } from "@/lib/portals.functions";

vi.mock("@tanstack/react-start", async (original) => ({
  ...await original<typeof import("@tanstack/react-start")>(),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/portals.functions", () => ({
  getHomezzPromotions: vi.fn(),
  promoteHomezzListing: vi.fn(),
  stopHomezzListingPromotion: vi.fn(),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

type TypeRow = { id: number; label: string; homezzRemaining: number | null; habitooRemaining: number | null; blocked: string | null };
const types = (over: Record<number, Partial<TypeRow>> = {}): TypeRow[] =>
  ([[3, "Premium"], [6, "Prima Pagină"], [9, "Top Listă"], [7, "Reînnoire instant"]] as const).map(([id, label]) => ({
    id, label, homezzRemaining: 0, habitooRemaining: null, blocked: null, ...over[id],
  }));
const offer = (over: Record<string, unknown>) => ({
  internalId: "16491", transaction: "sale", agentEmail: "agent@example.ro", active: null, available: {}, buttons: [], types: types(), error: null, notice: null, ...over,
});
const PROPERTY = "11111111-1111-4111-8111-111111111111";

async function render(reply: () => Promise<unknown>) {
  vi.mocked(getHomezzPromotions).mockImplementation(reply as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root!.render(<QueryClientProvider client={client}><HomezzPromotionsPanel propertyId={PROPERTY} /></QueryClientProvider>); });
  for (let i = 0; i < 20 && !container.querySelector("[data-homezz-promotions]"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  return container;
}
const box = (c: HTMLElement, id: number) => c.querySelector<HTMLButtonElement>(`[data-homezz-promotion-type="${id}"] [role="checkbox"]`)!;
const byText = (text: string) => Array.from(document.body.querySelectorAll("button")).find((b) => b.textContent === text)!;
const click = async (el: HTMLElement) => { await act(async () => { el.click(); }); };
const settle = async (done: () => boolean) => { for (let i = 0; i < 40 && !done(); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); }); };

describe("HomezzPromotionsPanel", () => {
  it("eșecul întregii citiri apare în card, nu se ascunde", async () => {
    const whole = await render(async () => ({ offers: [], error: "Promovările HomeZZ nu au putut fi citite: Lipsește cheia API HomeZZ.ro a agenției." }));
    expect(whole.querySelector('[role="alert"]')?.textContent).toBe("Promovările HomeZZ nu au putut fi citite: Lipsește cheia API HomeZZ.ro a agenției.");
    act(() => root!.unmount()); root = null; document.body.innerHTML = "";
    const thrown = await render(async () => { throw new Error("Acces refuzat"); });
    expect(thrown.querySelector('[role="alert"]')?.textContent).toBe("Promovările HomeZZ nu au putut fi citite: Acces refuzat");
  });

  it("eroarea de citire a ofertei apare cu textul exact, iar bifele rămân, cu HomeZZ necunoscut", async () => {
    const message = "HomeZZ a refuzat citirea promovărilor (check-promotions) pentru agentul agent@example.ro: Agent inexistent";
    const c = await render(async () => ({ offers: [offer({ error: message, types: types({ 3: { homezzRemaining: null }, 6: { homezzRemaining: null }, 9: { homezzRemaining: null }, 7: { homezzRemaining: null } }) })], error: null }));
    expect(c.querySelector("[data-homezz-read-error]")?.textContent).toBe(message);
    expect(c.querySelectorAll('[role="checkbox"]')).toHaveLength(4);
    expect(c.querySelector('[data-homezz-promotion-type="3"]')?.textContent).toContain("HomeZZ necunoscut");
    // Anunțul fără agent salvat nu are ce trimite.
    act(() => root!.unmount()); root = null; document.body.innerHTML = "";
    const orphan = await render(async () => ({ offers: [offer({ agentEmail: null, error: "Anunțul HomeZZ nu are un agent salvat.", types: [] })], error: null }));
    expect(orphan.querySelectorAll('[role="checkbox"]')).toHaveLength(0);
    expect(orphan.querySelectorAll("button")).toHaveLength(0);
  });

  it("cele patru bife apar și sunt active și când HomeZZ raportează 0, cu nota de avertizare", async () => {
    const c = await render(async () => ({ offers: [offer({ types: types({ 3: { habitooRemaining: 2 }, 6: { homezzRemaining: 1 } }) })], error: null }));
    const rows = Array.from(c.querySelectorAll("[data-homezz-promotion-type]"));
    expect(rows.map((r) => r.querySelector("label")?.textContent)).toEqual(["Premium", "Prima Pagină", "Top Listă", "Reînnoire instant"]);
    expect([3, 6, 9, 7].map((id) => box(c, id).disabled)).toEqual([false, false, false, false]);
    expect(rows[0]!.textContent).toContain("rămase: Habitoo 2 · HomeZZ 0");
    expect(rows[1]!.textContent).toContain("rămase: Habitoo nelimitat · HomeZZ 1");
    expect(rows[0]!.querySelector("[data-homezz-zero-note]")?.textContent).toBe("HomeZZ raportează 0 disponibile; trimiterea poate fi refuzată");
    expect(rows[1]!.querySelector("[data-homezz-zero-note]")).toBeNull();
    expect(c.textContent).toContain("Fără promovare activă");
    expect(byText("Trimite promovarea").disabled).toBe(true);
  });

  it("limita Habitoo atinsă dezactivează doar bifa acelui tip, cu mesajul de limită", async () => {
    const blocked = "Agentul Ana Pop a folosit toate promovările Premium alocate pe HomeZZ.";
    const c = await render(async () => ({ offers: [offer({ types: types({ 3: { habitooRemaining: 0, homezzRemaining: 5, blocked } }) })], error: null }));
    expect(box(c, 3).disabled).toBe(true);
    expect(c.querySelector('[data-homezz-promotion-type="3"] [data-homezz-limit-reached]')?.textContent).toBe(blocked);
    expect([6, 9, 7].map((id) => box(c, id).disabled)).toEqual([false, false, false]);
    await click(box(c, 3));
    expect(byText("Trimite promovarea").disabled).toBe(true);
    expect(promoteHomezzListing).not.toHaveBeenCalled();
  });

  it("trimiterea cere confirmare și face câte o cerere per tip bifat; refuzul HomeZZ apare cu textul exact", async () => {
    const refusal = "Nu mai ai promovari disponibile de tipul Top Lista";
    vi.mocked(promoteHomezzListing).mockImplementation((async ({ data }: { data: { promotionId: number } }) =>
      data.promotionId === 9 ? { ok: false, message: refusal } : { ok: true, message: "Premium a fost aplicată pe HomeZZ." }) as never);
    const c = await render(async () => ({ offers: [offer({})], error: null }));
    await click(box(c, 3));
    await click(box(c, 9));
    await click(byText("Trimite promovarea"));
    // Fără confirmare nu pleacă nimic.
    expect(promoteHomezzListing).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Trimiți pe HomeZZ: Premium, Top Listă?");
    await click(byText("Confirmă"));
    await settle(() => c.querySelector("[data-homezz-promotion-results]") !== null);
    expect(vi.mocked(promoteHomezzListing).mock.calls.map((call) => (call[0] as { data: unknown }).data)).toEqual([
      { propertyId: PROPERTY, internalId: "16491", confirmed: true, promotionId: 3 },
      { propertyId: PROPERTY, internalId: "16491", confirmed: true, promotionId: 9 },
    ]);
    expect(c.querySelector('[data-homezz-promotion-result="3"]')?.textContent).toBe("Premium: Premium a fost aplicată pe HomeZZ.");
    const failed = c.querySelector('[data-homezz-promotion-result="9"]')!;
    expect(failed.getAttribute("role")).toBe("alert");
    expect(failed.textContent).toBe(`Top Listă: ${refusal}`);
    // După trimitere cardul recitește promovarea activă și cele rămase.
    expect(vi.mocked(getHomezzPromotions).mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("promovarea activă și „Oprește promovarea” rămân", async () => {
    vi.mocked(stopHomezzListingPromotion).mockResolvedValue({ ok: true, message: "Promovarea a fost oprită pe HomeZZ." } as never);
    const c = await render(async () => ({ offers: [offer({ active: { promotionId: 3, label: "Premium", startDate: "2026-11-30", endDate: "2026-12-07" } })], error: null }));
    expect(c.textContent).toContain("Promovare activă: Premium (2026-11-30 – 2026-12-07)");
    await click(byText("Oprește promovarea"));
    await click(byText("Confirmă"));
    expect(stopHomezzListingPromotion).toHaveBeenCalledWith({ data: { propertyId: PROPERTY, internalId: "16491", confirmed: true, promotionId: 3 } });
  });
});
