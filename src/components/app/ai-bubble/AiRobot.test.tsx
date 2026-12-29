// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const m = vi.hoisted(() => ({ ask: vi.fn(), send: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  useLocation: () => ({ pathname: "/app", href: "/app", search: {} }),
  useRouter: () => ({ history: { replace: vi.fn() } }),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/hooks/use-ai-features", () => ({
  useAiFeatures: () => ({ isLoading: false, isEnabled: () => true }),
}));
vi.mock("@/lib/ai/ai-client", () => ({
  sendAiMessage: m.send,
  listAiConversations: vi.fn(async () => []),
  getAiConversation: vi.fn(async () => []),
  deleteAiConversation: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/ai/agents/crm/crm-client", () => ({
  askCrmAgent: m.ask,
  decideCrmAction: vi.fn(),
  listCrmAgentRuns: vi.fn(async () => []),
}));
vi.mock("@/lib/ai/agents/manager/manager-client", () => ({
  runManagerPlan: vi.fn(),
  decideManagerPlan: vi.fn(),
  listManagerPlans: vi.fn(async () => []),
}));
vi.mock("@/lib/ai/agents/marketing/marketing-client", () => ({ generateMarketing: vi.fn() }));

import { AiAgentBubble } from "./AiAgentBubble";
import { AiRobot } from "./AiRobot";
import { resetAssistantStore, setAssistantBusy } from "./assistant-store";

const roots: Root[] = [];
async function mount(element: React.ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push(root);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
  });
  return host;
}
const flush = () => act(async () => { await Promise.resolve(); });
const bubble = () => document.querySelector<HTMLButtonElement>('[data-testid="ai-agent-bubble"]');
const panelRobots = () => [...document.querySelectorAll('[data-testid="assistant-panel"] [data-testid="ai-robot"]')];

beforeEach(() => {
  m.ask.mockReset();
  resetAssistantStore();
});
afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.innerHTML = "";
});

describe("robotelul asistentului", () => {
  it("bula respiră în așteptare; cât lucrează Habi arată inelul și „Habi scrie…”", async () => {
    await mount(<AiAgentBubble />);
    expect(bubble()?.querySelector(".habi-breath")).not.toBeNull();
    expect(bubble()?.getAttribute("data-busy")).toBe("false");
    expect(bubble()?.querySelector('[data-testid="habi-ring"]')).toBeNull();
    expect(bubble()?.textContent).toContain("Habi – asistentul AI");
    act(() => setAssistantBusy(true));
    expect(bubble()?.getAttribute("data-busy")).toBe("true");
    expect(bubble()?.querySelector('[data-testid="habi-ring"]')?.className).toContain("status-spin");
    expect(bubble()?.querySelector('[data-testid="habi-typing"]')?.textContent).toBe("Habi scrie…");
    expect(bubble()?.querySelectorAll(".habi-dots > span")).toHaveLength(3);
    expect(bubble()?.getAttribute("aria-label")).toBe("Deschide Habi – asistentul AI");
    act(() => setAssistantBusy(false));
    expect(bubble()?.querySelector('[data-testid="habi-ring"]')).toBeNull();
  });

  it("butonul din colț randează capul robotelului și își păstrează eticheta", async () => {
    await mount(<AiAgentBubble />);
    const button = bubble();
    expect(button?.getAttribute("aria-label")).toBe("Deschide Habi – asistentul AI");
    expect(button?.textContent).toContain("Habi – asistentul AI");
    const robot = button?.querySelector('[data-testid="ai-robot"]');
    expect(robot?.getAttribute("data-variant")).toBe("head");
    expect(robot?.getAttribute("aria-hidden")).toBe("true");
    expect(robot?.querySelector(".ai-robot-arm")).toBeNull();
  });

  it("varianta mare are corp, bifă și mână; culorile vin din temă", async () => {
    const host = await mount(<AiRobot variant="full" waving />);
    const robot = host.querySelector('[data-testid="ai-robot"]');
    expect(robot?.getAttribute("data-waving")).toBe("true");
    expect(robot?.querySelector(".ai-robot-arm")).not.toBeNull();
    expect(robot?.querySelector(".ai-robot-eyes")?.querySelectorAll("circle")).toHaveLength(2);
    expect(robot?.querySelector(".ai-robot-bulb")?.getAttribute("fill")).toBe("var(--color-gold)");
    const html = host.innerHTML;
    for (const token of ["var(--color-navy)", "var(--color-gold)", "var(--color-ai)"]) expect(html).toContain(token);
    expect(html).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it("panoul arată robotelul mare în antet și în ecranul gol, deasupra sugestiilor", async () => {
    await mount(<AiAgentBubble />);
    await act(async () => { bubble()?.click(); });
    const robots = panelRobots();
    expect(robots).toHaveLength(2);
    for (const robot of robots) expect(robot.getAttribute("data-variant")).toBe("full");
    const empty = document.querySelector('[data-testid="assistant-empty"]');
    const suggestions = document.querySelector('[data-testid="assistant-suggestions"]');
    expect(empty?.querySelector('[data-testid="ai-robot"]')).not.toBeNull();
    expect(empty && suggestions ? empty.compareDocumentPosition(suggestions) & Node.DOCUMENT_POSITION_FOLLOWING : 0).toBeTruthy();
  });

  it("starea „gândește” apare cât timp se așteaptă răspunsul", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    m.send.mockReturnValue(new Promise((done) => { resolve = done; }));
    await mount(<AiAgentBubble />);
    await act(async () => { bubble()?.click(); });
    expect(panelRobots()[0]?.getAttribute("data-thinking")).toBe("false");
    const suggestion = [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Lead-uri fără follow-up");
    await act(async () => { suggestion?.click(); });
    await flush();
    expect(panelRobots()[0]?.getAttribute("data-thinking")).toBe("true");
    await act(async () => {
      resolve({ status: "ok", answer: "Niciun lead restant.", warnings: [], run: null });
    });
    await flush();
    const all = [...document.querySelectorAll("button")].find((b) => b.textContent === "Afișează tot");
    await act(async () => { all?.click(); });
    expect(document.body.textContent).toContain("Niciun lead restant.");
    expect(panelRobots()[0]?.getAttribute("data-thinking")).toBe("false");
  });
});

describe("animațiile robotelului", () => {
  const css = readFileSync("src/styles.css", "utf8");
  it("plutire 3 s, clipire 4 s, antenă 1,6 s, salut și „gândește”", () => {
    expect(css).toMatch(/\.ai-robot \{ animation: ai-robot-float 3s /);
    expect(css).toContain('.ai-robot[data-blink="true"]:not([data-thinking="true"]) .ai-robot-eyes { animation: ai-robot-wink var(--dur-fast) var(--ease-out) 1; }');
    expect(css).toMatch(/\.ai-robot-bulb \{[^}]*ai-robot-pulse 1\.6s /);
    expect(css).toMatch(/\.ai-robot\[data-waving="true"\] \.ai-robot-arm \{ animation: ai-robot-wave /);
    expect(css).toMatch(/\.ai-robot\[data-thinking="true"\] \.ai-robot-eyes \{ animation: ai-robot-think /);
  });
  it("se opresc toate la prefers-reduced-motion", () => {
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.ai-robot, \.ai-robot \* \{ animation: none !important; \}\s*\}/,
    );
  });
});
