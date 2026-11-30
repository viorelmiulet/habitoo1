// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const base = { availability: "available", companyDataMissing: [], request: null };
const catalogRows = [
  { ...base, id: "imobiliare_ro", displayName: "Imobiliare.ro", activated: true, activation: "approval", connectionStatus: "connected" },
  { ...base, id: "homezz", displayName: "HomeZZ", activated: true, activation: "approval", connectionStatus: "connected" },
  { ...base, id: "imo24", displayName: "imo24.ro", activated: false, activation: "self_service", connectionStatus: "disconnected" },
  {
    ...base, id: "vrexa", displayName: "Vrexa", activated: false, activation: "approval", connectionStatus: "disconnected",
    request: { status: "pending", requestedAt: "2026-11-01T10:00:00Z", rejectionReason: null },
  },
  { ...base, id: "zonata", displayName: "ZonaTa.ro", activated: true, activation: "approval", connectionStatus: "error" },
  { ...base, id: "housera", displayName: "Housera", activated: false, activation: "oauth", connectionStatus: "disconnected", houseraConfigured: true, houseraConnected: false, houseraOAuth: null },
  { ...base, id: "ascuns", displayName: "Neintegrat", availability: "planned", activated: false, activation: "approval", connectionStatus: "disconnected" },
];

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ to, children, className }: Record<string, unknown>) =>
      React.createElement("a", { href: String(to), className: className as string }, children as React.ReactNode),
  };
});
vi.mock("@tanstack/react-start", async (original) => ({
  ...await original<typeof import("@tanstack/react-start")>(),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/portal-activation.functions", () => ({
  getAgencyPortalCatalog: async () => catalogRows,
  selfActivatePortal: async () => ({}),
  requestPortalActivation: async () => ({}),
}));
vi.mock("@/lib/portals/slots.functions", () => ({
  getPortalSlotMatrix: async () => ({
    organizationId: "org-1", users: [],
    portals: [
      { portalId: "homezz", portalName: "HomeZZ", agencyTotal: 10, agencyUsed: 3, agencyRemaining: 7, cells: [] },
      { portalId: "imobiliare_ro", portalName: "Imobiliare.ro", agencyTotal: null, agencyUsed: 0, agencyRemaining: null, cells: [] },
    ],
  }),
}));
vi.mock("@/lib/portals/promotions/promotion-limits.functions", () => ({
  getPortalPromotionSummary: async () => ({ remaining: { homezz: 5 } }),
}));
vi.mock("@/lib/agency-portal-setup.functions", () => ({
  getAgencyPortalSetup: async ({ data }: { data: { portalId: string } }) => ({
    id: data.portalId, displayName: data.portalId === "homezz" ? "HomeZZ" : data.portalId, accessSource: "Datele de acces vin de la portal.",
    connection: { status: "connected", activated: true, hasPortalCredential: true, hasWebhookSecret: false, externalAccountId: "cont", endpointUrl: null, lastSyncAt: null, lastSyncError: null },
    fields: [{ key: "credential", target: "credentials", label: "Date de acces", secret: true }],
    supportsConnectionTest: true, keys: [], usesHabitooKey: false, feedUrl: null, feedUrlCsv: null, feedKeyHint: null, instructions: null,
  }),
  issueAgencyPortalApiKey: async () => ({}),
  revokeAgencyPortalApiKey: async () => ({}),
  saveAgencyPortalConnection: async () => ({}),
  setAgencyPortalActive: async () => ({}),
  testAgencyPortalConnection: async () => ({}),
}));
vi.mock("@/lib/portals/storia.functions", () => ({ startStoriaAuthorization: async () => ({ url: "" }) }));
vi.mock("@/lib/portals/olx.functions", () => ({ startOlxAuthorization: async () => ({ url: "" }) }));
vi.mock("@/lib/portals/zup.functions", () => ({
  startZupAuthorization: async () => ({ url: "" }),
  revokeZupAuthorization: async () => ({}),
  testZupAuthorization: async () => ({ ok: true, message: "" }),
}));
vi.mock("@/hooks/use-session", () => ({
  useCurrentUser: () => ({ isLoading: false, data: { roles: ["agency_admin"], organization: { id: "org-1" } } }),
}));
vi.mock("@/components/app/StoriaAccountControls", () => ({ StoriaAccountControls: () => null }));
vi.mock("@/components/app/HouseraConnectionControls", () => ({
  HouseraConnectionControls: () => <button data-housera-mock>Conectează cu Housera</button>,
  useHouseraCallbackToast: () => undefined,
}));
vi.mock("@/components/app/FacebookCatalogCard", () => ({ FacebookCatalogCard: () => null }));
vi.mock("@/components/app/LaCheieActivationPanel", () => ({ LaCheieActivationPanel: () => null }));
vi.mock("@/components/app/ImopediaPackageBoostInfo", () => ({ ImopediaPackageBoostInfo: () => null }));
vi.mock("@/components/app/ImobiliarePromotionsAdminCard", () => ({ ImobiliarePromotionsAdminCard: () => <section data-imobiliare-promotions /> }));
vi.mock("@/components/app/PortalSlotsCard", () => ({ PortalSlotsCard: ({ portalId }: { portalId?: string }) => <section data-slots={portalId} /> }));
vi.mock("@/components/app/PortalPromotionLimitsCard", () => ({
  portalHasPromotionLimits: (id: string) => id === "homezz",
  PortalPromotionLimitsCard: ({ portalId }: { portalId: string }) => <section data-promotion-limits={portalId} />,
}));
vi.mock("@/components/app/PortalAgentContactsCard", () => ({ PortalAgentContactsCard: ({ portalId }: { portalId: string }) => <section data-agent-contacts={portalId} /> }));
vi.mock("@/components/app/HomezzAgentsPanel", () => ({ HomezzAgentsPanel: () => <section data-homezz-agents /> }));
vi.mock("@/components/app/PortalLogo", () => ({
  PortalLogoStack: ({ name }: { name: string }) => <span data-logo>{name}</span>,
}));

import { AgencyPortalCatalogCard } from "./AgencyPortalCatalogCard";
import { PORTAL_GRID_CLASS } from "./PortalGridCard";

let root: ReturnType<typeof createRoot> | null = null;

async function flush() {
  for (let i = 0; i < 4; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

async function renderCard() {
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root?.render(<QueryClientProvider client={client}><AgencyPortalCatalogCard /></QueryClientProvider>);
  });
  await flush();
}

afterEach(() => {
  if (root) act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

function card(id: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-portal-card='${id}']`);
  if (!el) throw new Error(`cardul ${id} lipsește`);
  return el;
}
const cards = () => [...document.querySelectorAll<HTMLElement>("[data-portal-card]")];
const statusOf = (id: string) => card(id).querySelector("[data-portal-statuses]")?.textContent;

describe("grila de portaluri (Setări → Portaluri)", () => {
  it("afișează toate portalurile integrate ca grilă de carduri, nu ca listă", async () => {
    await renderCard();
    const grid = document.querySelector<HTMLElement>("[data-portal-grid]")!;
    expect(grid.className).toContain(PORTAL_GRID_CLASS);
    expect(PORTAL_GRID_CLASS).toContain("grid-cols-1");
    expect(PORTAL_GRID_CLASS).toContain("min-[420px]:grid-cols-2");
    expect(PORTAL_GRID_CLASS).toContain("lg:grid-cols-3");
    expect(PORTAL_GRID_CLASS).toContain("xl:grid-cols-4");
    expect(cards().map((c) => c.getAttribute("data-portal-card")).sort()).toEqual(
      ["homezz", "housera", "imo24", "imobiliare_ro", "vrexa", "zonata"],
    );
    expect(document.querySelector("ul.divide-y")).toBeNull();
  });

  it("fiecare card arată logo-ul, numele și starea corectă", async () => {
    await renderCard();
    for (const c of cards()) {
      expect(c.querySelector("[data-logo]")?.textContent).toBe(c.querySelector("h3")?.textContent);
    }
    expect(statusOf("homezz")).toBe("Activ");
    expect(statusOf("imobiliare_ro")).toBe("Activ");
    expect(statusOf("imo24")).toBe("Neactivat");
    expect(statusOf("housera")).toBe("Neactivat");
    expect(statusOf("vrexa")).toBe("Solicitat");
    expect(statusOf("zonata")).toBe("Eroare");
  });

  it("Imobiliare.ro e mereu ultimul, deși catalogul îl întoarce primul", async () => {
    await renderCard();
    const ids = cards().map((c) => c.getAttribute("data-portal-card"));
    expect(ids.at(-1)).toBe("imobiliare_ro");
    expect(ids.slice(0, -1)).toEqual(["homezz", "imo24", "vrexa", "zonata", "housera"]);
  });

  it("cardul arată pe scurt sloturile folosite și promovările rămase, doar unde există", async () => {
    await renderCard();
    expect(card("homezz").querySelector("[data-portal-summary]")?.textContent).toBe("Sloturi: 3 / 10Promovări rămase: 5");
    expect(card("imobiliare_ro").querySelector("[data-portal-summary]")).toBeNull();
    expect(card("imo24").querySelector("[data-portal-summary]")).toBeNull();
  });

  it("click pe card deschide panoul lateral cu secțiunile portalului", async () => {
    await renderCard();
    expect(document.querySelector("[data-portal-panel]")).toBeNull();
    await act(async () => { card("homezz").click(); });
    await flush();
    const panel = document.querySelector<HTMLElement>("[data-portal-panel='homezz']")!;
    expect(panel).toBeTruthy();
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(panel.querySelector("[data-agency-portal-setup='homezz']")).toBeTruthy();
    expect(panel.textContent).not.toContain("Înapoi la portaluri");
    const texts = [...panel.querySelectorAll("button")].map((b) => b.textContent?.trim());
    expect(texts).toContain("Testează conexiunea");
    expect(texts).toContain("Dezactivează");
    const test = [...panel.querySelectorAll("button")].find((b) => b.textContent?.includes("Testează conexiunea"))!;
    const slots = panel.querySelector("[data-slots='homezz']")!;
    const limits = panel.querySelector("[data-promotion-limits='homezz']")!;
    const agents = panel.querySelector("[data-homezz-agents]")!;
    expect(test.compareDocumentPosition(slots)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(slots.compareDocumentPosition(limits)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(limits.compareDocumentPosition(agents)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("Enter pe card deschide panoul, iar Housera păstrează conectarea proprie în panou", async () => {
    await renderCard();
    await act(async () => {
      card("housera").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await flush();
    const panel = document.querySelector<HTMLElement>("[data-portal-panel='housera']")!;
    expect(panel.querySelector("[data-portal-connection] [data-housera-mock]")).toBeTruthy();
    expect(card("housera").querySelector("[data-housera-mock]")).toBeNull();
  });
});
