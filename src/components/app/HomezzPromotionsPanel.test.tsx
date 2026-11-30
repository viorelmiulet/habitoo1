// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomezzPromotionsPanel } from "./HomezzPromotionsPanel";
import { getHomezzPromotions } from "@/lib/portals.functions";

vi.mock("@tanstack/react-start", async (original) => ({
  ...await original<typeof import("@tanstack/react-start")>(),
  useServerFn: (fn: unknown) => fn,
}));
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

const buttons = (enabled: boolean) => [
  { id: 3, label: "Premium", enabled, remaining: enabled ? 1 : 0 },
  { id: 6, label: "Prima Pagină", enabled: false, remaining: 0 },
  { id: 9, label: "Top Listă", enabled: false, remaining: 0 },
  { id: 7, label: "Reînnoire instant", enabled: false, remaining: 0 },
];
const offer = (over: Record<string, unknown>) => ({
  internalId: "16491", transaction: "sale", agentEmail: "agent@example.ro", active: null, available: {}, buttons: buttons(false), error: null, notice: null, ...over,
});

async function render(reply: () => Promise<unknown>) {
  vi.mocked(getHomezzPromotions).mockImplementation(reply as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root!.render(<QueryClientProvider client={client}><HomezzPromotionsPanel propertyId="11111111-1111-4111-8111-111111111111" /></QueryClientProvider>); });
  for (let i = 0; i < 20 && !container.querySelector("[data-homezz-promotions]"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  return container;
}

describe("HomezzPromotionsPanel", () => {
  it("eroarea de citire a ofertei apare în card cu textul exact", async () => {
    const message = "HomeZZ a refuzat citirea promovărilor (check-promotions) pentru agentul agent@example.ro: Agent inexistent";
    const c = await render(async () => ({ offers: [offer({ error: message })], error: null }));
    expect(c.querySelector('[role="alert"]')?.textContent).toBe(message);
    expect(c.querySelectorAll("button")).toHaveLength(0);
  });

  it("eșecul întregii citiri apare în card, nu se ascunde", async () => {
    const whole = await render(async () => ({ offers: [], error: "Promovările HomeZZ nu au putut fi citite: Lipsește cheia API HomeZZ.ro a agenției." }));
    expect(whole.querySelector('[role="alert"]')?.textContent).toBe("Promovările HomeZZ nu au putut fi citite: Lipsește cheia API HomeZZ.ro a agenției.");
    act(() => root!.unmount()); root = null; document.body.innerHTML = "";
    const thrown = await render(async () => { throw new Error("Acces refuzat"); });
    expect(thrown.querySelector('[role="alert"]')?.textContent).toBe("Promovările HomeZZ nu au putut fi citite: Acces refuzat");
  });

  it("agent fără promovări disponibile → mesajul, fără butoane de promovare", async () => {
    const notice = "Agentul agent@example.ro nu are promovări HomeZZ disponibile. Alocă-le din Portaluri → HomeZZ → Agenți HomeZZ.";
    const c = await render(async () => ({ offers: [offer({ notice })], error: null }));
    expect(c.querySelector("[data-homezz-no-promotions]")?.textContent).toBe(notice);
    expect(c.textContent).toContain("Fără promovare activă");
    expect(c.querySelectorAll("button")).toHaveLength(0);
  });

  it("cu promovări disponibile rămân butoanele, fără mesaj", async () => {
    const c = await render(async () => ({ offers: [offer({ buttons: buttons(true), available: { 3: { remaining: 1, text: null } } })], error: null }));
    expect(c.querySelector("[data-homezz-no-promotions]")).toBeNull();
    expect(c.querySelector('[role="alert"]')).toBeNull();
    const list = Array.from(c.querySelectorAll("button"));
    expect(list.map((b) => b.textContent)).toEqual(["Premium", "Prima Pagină", "Top Listă", "Reînnoire instant"]);
    expect(list.map((b) => b.disabled)).toEqual([false, true, true, true]);
  });
});
