// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HOMEZZ_DYNAMIC_ALLOCATION_NOTE, HomezzAgentsPanel, homezzActiveAdsLabel } from "./HomezzAgentsPanel";

vi.mock("@tanstack/react-start", async (original) => ({
  ...await original<typeof import("@tanstack/react-start")>(),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/agency-portal-setup.functions", () => ({
  getHomezzAgents: vi.fn(),
  activateHomezzAgentFn: vi.fn(),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | null = null;
let client: QueryClient | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  client?.clear();
  client = null;
  document.body.innerHTML = "";
});

const contractPromotions = [
  { id: 3, label: "Premium", total: 2, allocated: 0, remaining: 2 },
  { id: 6, label: "Prima Pagină", total: 2, allocated: 1, remaining: 1 },
  { id: 9, label: "Top Listă", total: 2, allocated: 2, remaining: 0 },
  { id: 7, label: "Reînnoire instant", total: 2, allocated: 0, remaining: 2 },
];

function renderRoster(dynamic: { contractSlots: { total: number; allocated: number; remaining: number } | null } | null = null) {
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["homezz-agents", "self"], {
    error: null,
    contractPromotions,
    allocationMode: dynamic ? "dynamic" : "selective",
    contractSlots: dynamic?.contractSlots ?? null,
    activeAds: dynamic ? 5 : 0,
    members: [
      {
        userId: "active", name: "Agent activ", email: "activ@example.ro", allocation: 10, active: true,
        assignedSlots: dynamic ? 0 : 10, remainingSlots: dynamic ? -5 : 8, activeAds: dynamic ? 5 : 0,
        promotions: contractPromotions.map((p) => ({ id: p.id, label: p.label, total: 0, remaining: 0, text: null })),
      },
      {
        userId: "inactive", name: "Agent neactivat", email: "neactivat@example.ro", allocation: null, active: false,
        assignedSlots: null, remainingSlots: null, activeAds: 0, promotions: [],
      },
    ],
  });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(<QueryClientProvider client={client!}><HomezzAgentsPanel /></QueryClientProvider>));
  return container;
}

describe("HomezzAgentsPanel", () => {
  it("afișează rezumatul contractului și promovările agentului activ doar în citire", () => {
    const container = renderRoster();
    const summary = container.querySelector("[data-homezz-contract-promotions]");
    expect(summary?.textContent).toContain("Premium 0/2 alocate · Prima Pagină 1/2 alocate · Top Listă 2/2 alocate · Reînnoire instant 0/2 alocate");

    const activeRow = Array.from(container.querySelectorAll("li")).find((li) => li.textContent?.includes("Agent activ"))!;
    const activePromotions = activeRow.querySelector("[data-homezz-agent-promotions]")!;
    expect(activePromotions.textContent).toBe("Premium: 0 rămase din 0 · Prima Pagină: 0 rămase din 0 · Top Listă: 0 rămase din 0 · Reînnoire instant: 0 rămase din 0");
    // Alocarea se salvează din tabelul „Promovări” al portalului, nu de aici.
    expect(container.querySelectorAll("input")).toHaveLength(0);
    expect(Array.from(container.querySelectorAll("button")).some((b) => b.textContent?.startsWith("Salvează"))).toBe(false);

    const inactiveRow = Array.from(container.querySelectorAll("li")).find((li) => li.textContent?.includes("Agent neactivat"))!;
    expect(inactiveRow.querySelector("[data-homezz-agent-promotions]")).toBeNull();
  });

  it("modul selectiv: sloturi alocate / rămase și alocarea Habitoo, fără nota de alocare dinamică", () => {
    const container = renderRoster();
    expect(container.textContent).toContain("Activ · 10 sloturi alocate, 8 rămase · alocare Habitoo: 10");
    expect(container.querySelector("[data-homezz-dynamic-allocation]")).toBeNull();
    expect(container.textContent).not.toContain("anunțuri active");
  });

  it("alocare dinamică: remaining_slots −5 → „5 anunțuri active”, rezumat din contract și fără alocare pe agent", () => {
    const container = renderRoster({ contractSlots: { total: 10, allocated: 0, remaining: 5 } });
    const activeRow = Array.from(container.querySelectorAll("li")).find((li) => li.textContent?.includes("Agent activ"))!;
    expect(activeRow.textContent).toContain("Activ · 5 anunțuri active");
    expect(activeRow.textContent).not.toContain("sloturi alocate");
    expect(container.textContent).not.toContain("alocare Habitoo");
    expect(container.textContent).not.toContain("fără alocare HomeZZ");
    expect(activeRow.querySelector("[data-homezz-agent-promotions]")).toBeNull();

    const summary = container.querySelector("[data-homezz-dynamic-allocation]")!;
    expect(summary.textContent).toContain("Alocare dinamică: 5 / 10 sloturi folosite din contract");
    expect(summary.textContent).toContain("Premium 0 / 2 · Prima Pagină 1 / 2 · Top Listă 2 / 2 · Reînnoire instant 0 / 2");
    expect(summary.textContent).toContain(HOMEZZ_DYNAMIC_ALLOCATION_NOTE);
    expect(container.querySelector("[data-homezz-contract-promotions]")).toBeNull();
  });

  it("alocare dinamică fără limită în contract → doar numărul folosit; acordul numeralelor", () => {
    const container = renderRoster({ contractSlots: null });
    expect(container.querySelector("[data-homezz-dynamic-allocation]")!.textContent).toContain("Alocare dinamică: 5 sloturi folosite din contract");
    expect([0, 1, 5, 20, 101].map(homezzActiveAdsLabel)).toEqual(["0 anunțuri active", "1 anunț activ", "5 anunțuri active", "20 de anunțuri active", "101 anunțuri active"]);
  });
});
