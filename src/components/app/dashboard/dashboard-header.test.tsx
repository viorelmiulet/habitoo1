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
  it("conținutul de sub model nu are titlu de pagină propriu: salutul e în AgencyHome", () => {
    render(<HomeDashboard organizationId="o1" />);
    expect(document.querySelectorAll("h1")).toHaveLength(0);
  });

  it("cardul Habitoo Catch e primul element al conținutului de sub model, urmat de cel al aplicației de telefon", () => {
    render(<HomeDashboard organizationId="o1" />);
    const page = document.querySelector('[data-tour="dashboard-overview"]');
    const card = page?.querySelector("section:first-child");
    expect(card?.querySelector(`a[href="${CHROME_EXTENSION_URL}"]`)).not.toBeNull();
    expect(card).not.toBeNull();
    // Cardul Habitoo Catch este chiar primul copil, în starea „niciun dispozitiv conectat”.
    expect(page?.firstElementChild).toBe(card);
    expect(card?.getAttribute("data-extension-state")).toBe("disconnected");
    // Restul datelor lipsesc (useHomeDashboard mockuit cu isLoading: true) și cardul tot apare.
    const mobile = page?.querySelector("section[data-mobile-app-promo]");
    expect(mobile).not.toBeNull();
    expect(mobile?.querySelector(`a[href="${ANDROID_APP_URL}"]`)).not.toBeNull();
    expect(mobile?.parentElement).toBe(page);
    expect(card!.compareDocumentPosition(mobile!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // „Mesajul zilei” vine după cardurile de sus.
    const tip = [...(page?.children ?? [])].find((el) => el.textContent?.includes("Mesajul zilei"));
    expect(tip).toBeDefined();
    expect(mobile!.compareDocumentPosition(tip!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("extrasele pe rol nu adaugă alte titluri de pagină", () => {
    render(<AgentDashboard />);
    expect(document.querySelectorAll("h1")).toHaveLength(0);
    render(<ManagerDashboard />);
    expect(document.querySelectorAll("h1")).toHaveLength(0);
  });
});
