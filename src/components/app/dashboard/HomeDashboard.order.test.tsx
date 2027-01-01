// @vitest-environment jsdom
// AC4: ordinea blocurilor de pe Acasă — indicatori → „Calculator rapid” + „Proprietari noi” → Pipeline → anunț → recomandări → ultimele.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const owners = vi.hoisted(() => ({ allowed: true }));

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ to, children, className }: Record<string, unknown>) =>
      React.createElement("a", { href: String(to), className: className as string }, children as React.ReactNode),
  };
});
vi.mock("@/components/habi/habi-look-context", () => ({ useHabiCopy: () => ({ recommends: "Habi îți recomandă" }) }));
vi.mock("@/hooks/use-home-dashboard", () => ({
  HOME_STAGES: ["new", "contacted", "viewing", "offer", "negotiation"],
  useHomeDashboard: () => ({
    isLoading: false,
    data: {
      metrics: {
        properties: { total: 3, createdAt: [] },
        leads: { total: 2, createdAt: [] },
        requests: { total: 1, createdAt: [] },
        contacts: { total: 4, createdAt: [] },
      },
      stages: [{ stage: "new", count: 2 }],
      latestProperties: [],
      latestLeads: [],
      today: [],
      recProperties: [],
      newMatches: [],
    },
  }),
}));
vi.mock("@/hooks/use-agency-leads-view", () => ({ useAgencyLeadsView: () => ({ showAgency: false, ownUserId: "u1" }) }));
vi.mock("@/components/app/AgencyLeadsSwitch", () => ({ AgencyLeadsSwitch: () => null }));
vi.mock("@/components/app/PropertyThumb", () => ({ PropertyThumb: () => null, usePropertyCovers: () => () => ({}) }));
vi.mock("./ExtensionPromoCard", () => ({ ExtensionPromoCard: () => null }));
vi.mock("./WhatsappConnectPrompt", () => ({ WhatsappConnectPrompt: () => null }));
vi.mock("./MobileAppPromoCard", () => ({ MobileAppPromoCard: () => null }));
vi.mock("./HomeCalculatorCard", () => ({ HomeCalculatorCard: () => <section data-testid="calc">Calculator rapid</section> }));
vi.mock("./HomeOwnersCard", () => ({
  HomeOwnersCard: () => (owners.allowed ? <section data-testid="owners">Proprietari noi în zona ta</section> : null),
}));
vi.mock("./HomeNewsStrip", () => ({ HomeNewsStrip: () => <div data-testid="news-strip" /> }));

import { HomeDashboard } from "./HomeDashboard";

let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLElement;

beforeEach(() => {
  owners.allowed = true;
  window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

/** Adevărat când `a` stă în pagină înaintea lui `b`. */
const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const byTestId = (id: string) => host.querySelector(`[data-testid="${id}"]`)!;
const heading = (text: string) => [...host.querySelectorAll("h2")].find((h) => h.textContent?.includes(text))!;

describe("Acasă: ordinea blocurilor (AC4)", () => {
  it("indicatori → cardurile → Pipeline → anunț → recomandări → ultimele", () => {
    act(() => root!.render(<HomeDashboard organizationId="o1" />));
    const metrics = [...host.querySelectorAll("[data-metric-card]")];
    expect(metrics).toHaveLength(4);
    const chain = [
      metrics[3]!,
      byTestId("home-tools-row"),
      heading("Pipeline lead-uri"),
      byTestId("news-strip"),
      byTestId("home-recommendations"),
      heading("Ultimele proprietăți"),
      heading("Ultimele lead-uri"),
    ];
    chain.forEach((el) => expect(el).toBeTruthy());
    for (let i = 0; i < chain.length - 1; i += 1) expect(before(chain[i]!, chain[i + 1]!)).toBe(true);
    const row = byTestId("home-tools-row");
    expect([...row.children].map((c) => c.getAttribute("data-testid"))).toEqual(["calc", "owners"]);
    expect(byTestId("home-recommendations").textContent).toContain("Habi îți recomandă");
  });

  it("fără drept la „Anunțuri particulari”, calculatorul rămâne singur și ocupă tot rândul", () => {
    owners.allowed = false;
    act(() => root!.render(<HomeDashboard organizationId="o1" />));
    const row = byTestId("home-tools-row");
    expect([...row.children].map((c) => c.getAttribute("data-testid"))).toEqual(["calc"]);
    expect(row.className).toContain("lg:[&>:only-child]:col-span-2");
    expect(before(row, heading("Pipeline lead-uri"))).toBe(true);
  });
});
