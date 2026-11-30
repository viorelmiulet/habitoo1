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
  internalId: "16491", transaction: "sale", agentEmail: "agent@example.ro", active: null, actives: [], available: {}, buttons: [], types: types(), error: null, notice: null, ...over,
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
const byText = (text: string) => Array.from(document.body.querySelectorAll("button")).find((b) => b.textContent === text) as HTMLButtonElement;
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
    expect(c.querySelectorAll('[role="checkbox"]')).toHaveLength(3);
    expect(c.querySelector('[data-homezz-promotion-type="3"]')?.textContent).toContain("HomeZZ necunoscut");
    // Anunțul fără agent salvat nu are ce trimite.
    act(() => root!.unmount()); root = null; document.body.innerHTML = "";
    const orphan = await render(async () => ({ offers: [offer({ agentEmail: null, error: "Anunțul HomeZZ nu are un agent salvat.", types: [] })], error: null }));
    expect(orphan.querySelectorAll('[role="checkbox"]')).toHaveLength(0);
    expect(orphan.querySelectorAll("button")).toHaveLength(0);
  });

  it("fiecare tip e o bifă activă și când HomeZZ raportează 0; reînnoirea instant e buton, iar „Trimite promovarea” nu mai există", async () => {
    const c = await render(async () => ({ offers: [offer({ types: types({ 3: { habitooRemaining: 2 }, 6: { homezzRemaining: 1 } }) })], error: null }));
    const rows = Array.from(c.querySelectorAll("[data-homezz-promotion-type]"));
    expect(rows.map((r) => r.getAttribute("data-homezz-promotion-type"))).toEqual(["3", "6", "9", "7"]);
    expect(rows.slice(0, 3).map((r) => r.querySelector("label")?.textContent)).toEqual(["Premium", "Prima Pagină", "Top Listă"]);
    expect(c.querySelectorAll('[role="checkbox"]')).toHaveLength(3);
    expect([3, 6, 9].map((id) => box(c, id).disabled)).toEqual([false, false, false]);
    expect([3, 6, 9].map((id) => box(c, id).getAttribute("aria-checked"))).toEqual(["false", "false", "false"]);
    expect(rows[0]!.textContent).toBe("Premiumrămase: Habitoo 2 · HomeZZ 0");
    expect(rows[3]!.querySelector("button")?.textContent).toBe("Reînnoiește acum");
    expect(c.textContent).not.toContain("HomeZZ raportează 0 disponibile");
    expect(c.textContent).not.toContain("a folosit toate promovările");
    expect(byText("Trimite promovarea")).toBeUndefined();
    expect(byText("Retrage")).toBeUndefined();
  });

  it("bifarea trimite promovarea imediat, cu o singură cerere și fără nicio confirmare", async () => {
    let finish!: (value: unknown) => void;
    vi.mocked(promoteHomezzListing).mockImplementation((() => new Promise((resolve) => { finish = resolve; })) as never);
    const c = await render(async () => ({ offers: [offer({})], error: null }));
    await click(box(c, 3));
    expect(document.body.querySelector('[role="dialog"], [role="alertdialog"]')).toBeNull();
    expect(byText("Confirmă")).toBeUndefined();
    expect(promoteHomezzListing).toHaveBeenCalledTimes(1);
    expect(promoteHomezzListing).toHaveBeenCalledWith({ data: { propertyId: PROPERTY, internalId: "16491", confirmed: true, promotionId: 3 } });
    // Cât rulează cererea, bifa e dezactivată, cu indicator de încărcare.
    expect(box(c, 3).disabled).toBe(true);
    expect(c.querySelector('[data-homezz-promotion-type="3"] [data-homezz-promotion-loading]')).not.toBeNull();
    expect(box(c, 6).disabled).toBe(false);
    await act(async () => { finish({ ok: true, message: "Premium a fost aplicată pe HomeZZ." }); });
    await settle(() => !box(c, 3).disabled);
    expect(box(c, 3).getAttribute("aria-checked")).toBe("true");
    expect(promoteHomezzListing).toHaveBeenCalledTimes(1);
    expect(stopHomezzListingPromotion).not.toHaveBeenCalled();
    // După cerere cardul recitește promovările active.
    expect(vi.mocked(getHomezzPromotions).mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("tipurile active apar bifate, cu perioada; debifarea retrage imediat, cu o singură cerere și fără confirmare", async () => {
    vi.mocked(stopHomezzListingPromotion).mockResolvedValue({ ok: true, message: "Promovarea a fost oprită pe HomeZZ." } as never);
    const actives = [
      { promotionId: 3, label: "Premium", startDate: "2026-11-30 09:41:37", endDate: "2026-12-27 23:59:59" },
      { promotionId: 9, label: "Top Listă", startDate: "2026-11-30 09:41:43", endDate: "2026-12-27 23:59:59" },
    ];
    const c = await render(async () => ({ offers: [offer({ active: actives[0], actives })], error: null }));
    expect([3, 6, 9].map((id) => box(c, id).getAttribute("aria-checked"))).toEqual(["true", "false", "true"]);
    expect(c.querySelector('[data-homezz-promotion-type="3"] [data-homezz-promotion-period]')?.textContent).toBe("(30.11.2026 09:41 – 27.12.2026 23:59)");
    expect(c.querySelector('[data-homezz-promotion-type="6"] [data-homezz-promotion-period]')).toBeNull();
    await click(box(c, 9));
    expect(document.body.querySelector('[role="dialog"], [role="alertdialog"]')).toBeNull();
    await settle(() => box(c, 9).getAttribute("aria-checked") === "false");
    expect(stopHomezzListingPromotion).toHaveBeenCalledTimes(1);
    expect(stopHomezzListingPromotion).toHaveBeenCalledWith({ data: { propertyId: PROPERTY, internalId: "16491", confirmed: true, promotionId: 9 } });
    expect(promoteHomezzListing).not.toHaveBeenCalled();
    expect(box(c, 9).getAttribute("aria-checked")).toBe("false");
    expect(box(c, 3).getAttribute("aria-checked")).toBe("true");
  });

  it("la eroare bifa revine la starea anterioară, cu mesajul exact al portalului dedesubt, fără reîncercare", async () => {
    const refusal = "Nu mai ai promovari disponibile de tipul Top Lista";
    vi.mocked(promoteHomezzListing).mockResolvedValue({ ok: false, message: refusal } as never);
    vi.mocked(stopHomezzListingPromotion).mockRejectedValue(new Error("HomeZZ nu a răspuns"));
    const actives = [{ promotionId: 3, label: "Premium", startDate: "2026-11-30 09:41:37", endDate: "2026-12-27 23:59:59" }];
    const c = await render(async () => ({ offers: [offer({ active: actives[0], actives })], error: null }));
    await click(box(c, 9));
    await settle(() => c.querySelector('[data-homezz-promotion-error="9"]') !== null);
    const failed = c.querySelector('[data-homezz-promotion-error="9"]')!;
    expect(failed.getAttribute("role")).toBe("alert");
    expect(failed.textContent).toBe(refusal);
    expect(box(c, 9).getAttribute("aria-checked")).toBe("false");
    expect(box(c, 9).disabled).toBe(false);
    expect(promoteHomezzListing).toHaveBeenCalledTimes(1);
    // Retragerea eșuată lasă bifa bifată.
    await click(box(c, 3));
    await settle(() => c.querySelector('[data-homezz-promotion-error="3"]') !== null);
    expect(c.querySelector('[data-homezz-promotion-error="3"]')?.textContent).toBe("HomeZZ nu a răspuns");
    expect(box(c, 3).getAttribute("aria-checked")).toBe("true");
    expect(stopHomezzListingPromotion).toHaveBeenCalledTimes(1);
  });

  it("limita Habitoo atinsă blochează bifarea, cu mesajul limitei sub bifă", async () => {
    const blocked = "Agentul Ana Pop a folosit toate promovările Premium alocate pe HomeZZ.";
    // Serverul nu trimite nimic către HomeZZ pentru tipul cu limita atinsă și întoarce mesajul de limită.
    vi.mocked(promoteHomezzListing).mockResolvedValue({ ok: false, message: blocked } as never);
    const c = await render(async () => ({ offers: [offer({ types: types({ 3: { habitooRemaining: 0, homezzRemaining: 5, blocked } }) })], error: null }));
    expect(c.textContent).not.toContain("a folosit toate promovările");
    expect(box(c, 3).disabled).toBe(false);
    await click(box(c, 3));
    await settle(() => c.querySelector('[data-homezz-promotion-error="3"]') !== null);
    expect(c.querySelector('[data-homezz-promotion-error="3"]')?.textContent).toBe(blocked);
    expect(box(c, 3).getAttribute("aria-checked")).toBe("false");
  });

  it("„Reînnoiește acum” trimite reînnoirea instant direct, fără confirmare", async () => {
    vi.mocked(promoteHomezzListing).mockResolvedValue({ ok: true, message: "Reînnoire instant a fost aplicată pe HomeZZ." } as never);
    const c = await render(async () => ({ offers: [offer({})], error: null }));
    await click(byText("Reînnoiește acum"));
    expect(document.body.querySelector('[role="dialog"], [role="alertdialog"]')).toBeNull();
    await settle(() => c.querySelector('[data-homezz-promotion-type="7"] [role="status"]') !== null);
    expect(promoteHomezzListing).toHaveBeenCalledTimes(1);
    expect(promoteHomezzListing).toHaveBeenCalledWith({ data: { propertyId: PROPERTY, internalId: "16491", confirmed: true, promotionId: 7 } });
    expect(c.querySelector('[data-homezz-promotion-type="7"] [role="status"]')?.textContent).toBe("Reînnoire instant a fost aplicată pe HomeZZ.");
  });
});
