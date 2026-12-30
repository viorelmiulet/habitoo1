// @vitest-environment jsdom
// HB1 — Habi la vedere: rândul din meniu, robotul de pe Acasă, bula și căutarea deschid aceeași conversație.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const m = vi.hoisted(() => ({ enabled: true, pathname: "/app", hash: "" }));
vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ to, hash, children, activeOptions, activeProps, search, ...rest }: Record<string, unknown>) => {
      void activeOptions; void activeProps; void search;
      return React.createElement("a", { href: `${String(to)}${hash ? `#${String(hash)}` : ""}`, ...rest }, children as React.ReactNode);
    },
    useRouterState: ({ select }: { select: (state: { location: { pathname: string; hash: string } }) => unknown }) => select({ location: m }),
    useLocation: () => ({ pathname: m.pathname, href: m.pathname, search: {} }),
    useRouter: () => ({ history: { replace: vi.fn() } }),
  };
});
vi.mock("@tanstack/react-start", async (importOriginal) => ({ ...(await importOriginal<typeof import("@tanstack/react-start")>()), useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/home-frame.functions", () => ({ getHomeFrame: {}, getPlatformHome: {} }));
vi.mock("@/hooks/use-agency-leads-view", () => ({ useAgencyLeadsView: () => ({ canToggle: false, showAgency: false, setShowAgency: vi.fn(), ownUserId: null }) }));
vi.mock("@/hooks/use-ai-features", () => ({
  useAiFeatures: () => ({ isLoading: false, isEnabled: (key: string) => m.enabled && key === "ai_assistant" }),
}));
// Niciun apel real către AI: toate drumurile spre server sunt înlocuite.
const ai = vi.hoisted(() => ({ send: vi.fn(), ask: vi.fn(), plan: vi.fn(), generate: vi.fn() }));
vi.mock("@/lib/ai/ai-client", () => ({ sendAiMessage: ai.send, listAiConversations: vi.fn(async () => []), getAiConversation: vi.fn(), deleteAiConversation: vi.fn() }));
vi.mock("@/lib/ai/agents/crm/crm-client", () => ({ askCrmAgent: ai.ask, decideCrmAction: vi.fn(), listCrmAgentRuns: vi.fn(async () => []), readPortalActionOutcome: vi.fn() }));
vi.mock("@/lib/ai/agents/manager/manager-client", () => ({ runManagerPlan: ai.plan, decideManagerPlan: vi.fn(), listManagerPlans: vi.fn(async () => []) }));
vi.mock("@/lib/ai/agents/marketing/marketing-client", () => ({ generateMarketing: ai.generate }));

import { AiAgentBubble } from "./AiAgentBubble";
import { BUBBLE_GAP, bubbleLift, type StuckBar } from "./bubble-lift";
import { openAssistantWith, resetAssistantStore, setAssistantOpen } from "./assistant-store";
import { AppSidebar, HABI_AFTER, agencyNavFor, superadminNav } from "@/components/app/AppSidebar";
import { AgencyHomeView } from "@/components/app/home/AgencyHome";
import { TooltipProvider } from "@/components/ui/tooltip";
import { HABI_ASK, dayBounds, habiHint, type HomeFrameData } from "@/lib/home-frame";

const roots: Root[] = [];
async function mount(element: React.ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push(root);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(<QueryClientProvider client={client}><TooltipProvider>{element}</TooltipProvider></QueryClientProvider>);
  });
  return host;
}
afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.innerHTML = "";
  resetAssistantStore();
  m.enabled = true;
  m.pathname = "/app";
  vi.clearAllMocks();
});

const NOW = new Date(2026, 11, 30, 10, 0);
const DATA = { leads: 4, contracts: 1, matches: 0, noDescription: 2, oldestNewLeadAt: new Date(2026, 11, 30, 8, 0).toISOString() } as unknown as HomeFrameData;
const menuHabi = () => document.querySelector<HTMLButtonElement>("button[data-habi-row]");
const homeHabi = () => document.querySelector<HTMLButtonElement>('[data-testid="home-habi"]');
const bubble = () => document.querySelector<HTMLButtonElement>('[data-testid="ai-agent-bubble"]');
const panels = () => document.querySelectorAll('[data-testid="assistant-panel"]');
const press = async (el: HTMLElement | null) => {
  if (!el) throw new Error("lipsește elementul de apăsat");
  await act(async () => { el.click(); });
  await act(async () => { await Promise.resolve(); });
};
const closePanel = async () => { await act(async () => { setAssistantOpen(false); }); };

function Home({ habi, noData = false, onHabi = () => setAssistantOpen(true) }: { habi: boolean; noData?: boolean; onHabi?: () => void }) {
  const data = noData ? undefined : DATA;
  return <AgencyHomeView firstName="Ana" agencyName="Agenția Exemplu" groups={agencyNavFor(true)} data={data} loading={false} failed={false} onRetry={() => undefined} now={NOW} days={dayBounds(NOW)} habi={habi} onHabi={onHabi} />;
}
function Shell({ variant = "agency" as const, collapsed = false, onNavigate }: { variant?: "agency" | "platform"; collapsed?: boolean; onNavigate?: () => void }) {
  return (
    <>
      <AppSidebar groups={variant === "platform" ? superadminNav : agencyNavFor(true)} variant={variant} collapsed={collapsed} onToggleCollapse={onNavigate ? undefined : () => undefined} onNavigate={onNavigate} />
      <AiAgentBubble />
    </>
  );
}

describe("HB1 — Habi în meniu", () => {
  it("apare imediat sub „Acasă”, cu iconița lui, când asistentul e pornit pe agenție", async () => {
    await mount(<Shell />);
    const row = menuHabi();
    expect(row?.textContent).toBe("Habi");
    expect(row?.querySelector(".hb-ic, svg")).not.toBeNull();
    const order = [...document.querySelectorAll(".hb-nav > *")].map((el) => (el as HTMLElement).dataset["habiRow"] !== undefined ? "habi" : el.getAttribute("href"));
    expect(order.indexOf("habi")).toBe(order.indexOf(HABI_AFTER) + 1);
    expect(document.querySelectorAll("button[data-habi-row]")).toHaveLength(1);
  });

  it("lipsește cu asistentul oprit, iar bula nu apare", async () => {
    m.enabled = false;
    await mount(<Shell />);
    expect(menuHabi()).toBeNull();
    expect(bubble()).toBeNull();
  });

  it("lipsește din meniul platformei și dintr-un meniu fără bulă montată (superadmin fără agenție)", async () => {
    await mount(<Shell variant="platform" />);
    expect(menuHabi()).toBeNull();
    act(() => { for (const root of roots.splice(0)) root.unmount(); });
    document.body.innerHTML = "";
    await mount(<AppSidebar groups={agencyNavFor(true)} onToggleCollapse={() => undefined} />);
    expect(menuHabi()).toBeNull();
  });

  it("rămâne în meniul restrâns, doar ca iconiță cu nume pentru cititorul de ecran", async () => {
    await mount(<Shell collapsed />);
    expect(menuHabi()?.textContent).toBe("");
    expect(menuHabi()?.getAttribute("aria-label")).toBe("Deschide Habi – asistentul AI");
  });

  it("în meniul de pe telefon închide meniul și deschide conversația", async () => {
    const close = vi.fn();
    await mount(<Shell onNavigate={close} />);
    await press(menuHabi());
    expect(close).toHaveBeenCalledTimes(1);
    expect(panels()).toHaveLength(1);
  });
});

describe("HB1 — o singură conversație, din orice loc", () => {
  it("se deschide din meniu, din bulă, din căutare și de pe Acasă, mereu în același panou", async () => {
    await mount(<><Shell /><Home habi /></>);
    expect(panels()).toHaveLength(0);
    for (const open of [() => press(menuHabi()), () => press(bubble()), async () => { await act(async () => { openAssistantWith("apartamente în Exemplu"); }); }, () => press(homeHabi())]) {
      await open();
      expect(panels()).toHaveLength(1);
      expect(bubble()?.getAttribute("aria-expanded")).toBe("true");
      expect(menuHabi()?.getAttribute("aria-expanded")).toBe("true");
      await closePanel();
      expect(panels()).toHaveLength(0);
    }
  });

  it("apăsările repetate nu deschid al doilea panou și nu trimit nimic către AI", async () => {
    await mount(<><Shell /><Home habi /></>);
    await press(menuHabi());
    await act(async () => { openAssistantWith("text pregătit"); });
    await act(async () => { setAssistantOpen(true); });
    expect(panels()).toHaveLength(1);
    expect(document.querySelector<HTMLTextAreaElement>('[data-testid="assistant-panel"] textarea')?.value).toBe("text pregătit");
    for (const call of Object.values(ai)) expect(call).not.toHaveBeenCalled();
  });
});

describe("HB1 — Habi lângă salut", () => {
  it("arată prima recomandare reală din „Te așteaptă”", async () => {
    expect(habiHint(DATA, NOW)).toBe("4 lead-uri fără răspuns");
    await mount(<Home habi />);
    expect(homeHabi()?.textContent).toBe("4 lead-uri fără răspuns");
    expect(homeHabi()?.closest(".hb-hello")?.querySelector("h1")?.textContent).toBe("Bună, Ana");
    expect(document.querySelectorAll("h1")).toHaveLength(1);
  });

  it("fără recomandări sau fără date întreabă „Cu ce te ajut?”", async () => {
    expect(HABI_ASK).toBe("Cu ce te ajut?");
    expect(habiHint(undefined, NOW)).toBe(HABI_ASK);
    expect(habiHint({ leads: 0, contracts: 0, matches: 0, noDescription: 0 } as unknown as HomeFrameData, NOW)).toBe(HABI_ASK);
    expect(habiHint({ leads: undefined, contracts: 1 } as unknown as HomeFrameData, NOW)).toBe("Un contract de semnat");
    await mount(<Home habi noData />);
    expect(homeHabi()?.textContent).toBe(HABI_ASK);
  });

  it("lipsește cu asistentul oprit, iar apăsarea doar deschide conversația", async () => {
    await mount(<Home habi={false} />);
    expect(homeHabi()).toBeNull();
    const open = vi.fn();
    await mount(<Home habi onHabi={open} />);
    await press(homeHabi());
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe("HB1 — bula nu stă peste bara de salvare sau peste „+”", () => {
  // RB1: regula compară locul barei de pe ecran cu locul de odihnă al robotului (telefon de 390 × 844, bara aplicației de 72 px).
  const VIEW = 844;
  const bubbleBox = { left: 308, right: 378, top: 686, bottom: 772 };
  const bar = (over: Partial<StuckBar> = {}): StuckBar => ({ left: 0, right: 390, top: VIEW - 72 - 120, height: 120, stuck: true, ...over });

  it("urcă deasupra unei bare lipite jos, oricât de înaltă", () => {
    expect(bubbleLift(bubbleBox, [], VIEW)).toBe(0);
    expect(bubbleLift(bubbleBox, [bar()], VIEW)).toBe(72 + 120 + BUBBLE_GAP);
    expect(bubbleLift(bubbleBox, [bar({ top: VIEW - 72 - 68, height: 68 }), bar({ top: VIEW - 72 - 180, height: 180 })], VIEW)).toBe(72 + 180 + BUBBLE_GAP);
  });

  it("nu se mișcă pentru o bară din fluxul paginii, una care nu ajunge sub ea sau una rămasă mai sus", () => {
    expect(bubbleLift(bubbleBox, [bar({ stuck: false })], VIEW)).toBe(0);
    expect(bubbleLift(bubbleBox, [bar({ right: 300 })], VIEW)).toBe(0);
    expect(bubbleLift(bubbleBox, [bar({ height: 0 })], VIEW)).toBe(0);
    expect(bubbleLift(bubbleBox, [bar({ top: 540 })], VIEW)).toBe(0);
  });

  it("pune distanța măsurată pe bulă și o scoate când bara dispare", async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
    vi.stubGlobal("innerHeight", VIEW);
    const flush = async () => { await act(async () => { await Promise.resolve(); for (const cb of frames.splice(0)) cb(0); }); };
    const box = (top: number, height: number, left = 0, width = 390) => ({ left, right: left + width, top, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
    const saveBar = document.createElement("div");
    saveBar.setAttribute("data-bottom-save-bar", "");
    saveBar.style.position = "sticky";
    saveBar.getBoundingClientRect = () => box(VIEW - 72 - 120, 120);
    document.body.appendChild(saveBar);
    await mount(<AiAgentBubble />);
    const el = bubble();
    if (!el) throw new Error("lipsește bula");
    el.getBoundingClientRect = () => box(686, 86, 308, 70);
    document.querySelector<HTMLElement>("[data-habi-rest]")!.getBoundingClientRect = () => box(772, 0, 390, 0);
    await flush();
    expect(el.style.getPropertyValue("--habi-lift")).toBe(`${72 + 120 + BUBBLE_GAP}px`);
    saveBar.remove();
    await flush();
    expect(el.style.getPropertyValue("--habi-lift")).toBe("");
    vi.unstubAllGlobals();
  });

  it("stilul ține robotul din colț deasupra barei de jos de pe telefon și folosește culorile temei", () => {
    const css = readFileSync("src/styles.css", "utf8");
    // RB1: robotul a luat locul bulei; regula pentru bare a rămas aceeași.
    const rule = css.match(/\n\.habi-bub \{[^}]*\}/)?.[0] ?? "";
    expect(rule).toContain("bottom: max(var(--habi-bottom), var(--habi-lift, 0px))");
    expect(css).toContain("@media (max-width: 767.98px) { :root { --habi-bottom: calc(env(safe-area-inset-bottom) + 4.5rem); } }");
    expect(css).toMatch(/\.habi-bub-say \{[^}]*background: var\(--habi-b2\)/);
    expect(rule).toContain("color: var(--foreground)");
    expect(rule).not.toMatch(/#0B1220|#EAF0FF|rgba\(91, 228, 255/);
    expect(css).not.toContain("body:has([data-bottom-save-bar])");
    for (const file of ["src/routes/_authenticated/app.properties.new.tsx", "src/routes/_authenticated/app.properties.$id.tsx", "src/routes/_authenticated/app.acp.new.tsx", "src/routes/_authenticated/app.collaboration.tsx", "src/routes/_authenticated/app.settings.tsx", "src/components/app/SupportThread.tsx"]) {
      expect(readFileSync(file, "utf8"), file).toContain("data-bottom-save-bar");
    }
  });
});
