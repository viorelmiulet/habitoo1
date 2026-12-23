// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ to, children, className, ...rest }: Record<string, unknown>) =>
      React.createElement(
        "a",
        { href: String(to), className: className as string, ...rest },
        children as React.ReactNode,
      ),
  };
});
vi.mock("@tanstack/react-query", () => ({
  // Interogarea extensiei răspunde „niciun dispozitiv conectat”; toate celelalte rămân în încărcare.
  useQuery: (options: { queryKey?: readonly unknown[] }) =>
    options?.queryKey?.[0] === "extension-tokens" && options.queryKey.length === 1
      ? { data: [], isLoading: false, isError: false, refetch: vi.fn() }
      : { data: undefined, isLoading: true, isError: false, refetch: vi.fn() },
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: () => vi.fn(),
}));
vi.mock("@/lib/dashboard.functions", () => ({
  getAgentDashboard: {},
  getManagerDashboard: {},
  completeDashboardTask: {},
}));
vi.mock("@/hooks/use-session", () => ({
  useCurrentUser: () => ({
    data: {
      userId: "u1",
      role: "agent",
      profile: { full_name: "Ana Pop" },
      organization: { id: "o1", name: "MVA Imobiliare" },
    },
  }),
}));
vi.mock("@/hooks/use-home-dashboard", () => ({
  HOME_STAGES: [],
  useHomeDashboard: () => ({ data: undefined, isLoading: true }),
}));
vi.mock("@/components/app/PropertyThumb", () => ({ PropertyThumb: () => null, usePropertyCovers: () => () => ({}) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {} } }));

import { AgentDashboard } from "./AgentDashboard";
import { ManagerDashboard } from "./ManagerDashboard";
import { HomeDashboard } from "./HomeDashboard";
import { CHROME_EXTENSION_URL } from "@/components/marketing/chrome-extension-content";
import { ANDROID_APP_URL } from "@/components/marketing/mobile-app-content";

let root: ReturnType<typeof createRoot> | null = null;

function render(node: React.ReactNode) {
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(node));
}

afterEach(() => {
  if (root) act(() => root?.unmount());
  root = null;
});

describe("pagina Acasă", () => {
  it("un singur h1 cu salutul după ora locală", () => {
    render(<HomeDashboard organizationId="o1" firstName="Ana" />);
    const h1 = document.querySelectorAll("h1");
    expect(h1).toHaveLength(1);
    expect(h1[0].textContent).toMatch(/^Bună (dimineața|ziua|seara), Ana$/);
  });

  it("cardul Habitoo Catch e primul element, deasupra bannerului de salut", () => {
    render(<HomeDashboard organizationId="o1" firstName="Ana" />);
    const page = document.querySelector('[data-tour="dashboard-overview"]');
    const card = page?.querySelector("section:first-child");
    expect(card?.querySelector(`a[href="${CHROME_EXTENSION_URL}"]`)).not.toBeNull();
    const h1 = document.querySelector("h1");
    expect(card).not.toBeNull();
    expect(h1).not.toBeNull();
    // Cardul Habitoo Catch este chiar primul copil al paginii, în starea „niciun dispozitiv conectat”.
    expect(page?.firstElementChild).toBe(card);
    expect(card?.getAttribute("data-extension-state")).toBe("disconnected");
    // Restul datelor lipsesc (useHomeDashboard mockuit cu isLoading: true) și cardul tot apare.
    expect(card!.compareDocumentPosition(h1!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Cardul aplicației pentru Android vine după Habitoo Catch și tot înaintea salutului.
    const mobile = page?.querySelector("section[data-mobile-app-promo]");
    expect(mobile).not.toBeNull();
    expect(mobile?.querySelector(`a[href="${ANDROID_APP_URL}"]`)).not.toBeNull();
    expect(mobile?.parentElement).toBe(page);
    expect(card!.compareDocumentPosition(mobile!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(mobile!.compareDocumentPosition(h1!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("extrasele pe rol nu adaugă alte titluri de pagină", () => {
    render(<AgentDashboard />);
    expect(document.querySelectorAll("h1")).toHaveLength(0);
    render(<ManagerDashboard />);
    expect(document.querySelectorAll("h1")).toHaveLength(0);
  });
});
