// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const m = vi.hoisted(() => ({
  path: "/app",
  search: {} as Record<string, unknown>,
  enabled: true,
  replace: vi.fn(),
  send: vi.fn(),
  ask: vi.fn(),
  decide: vi.fn(),
  runPlan: vi.fn(),
  decidePlan: vi.fn(),
  generate: vi.fn(),
  list: vi.fn(),
  get: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  useLocation: () => ({ pathname: m.path, href: m.path, search: m.search }),
  useRouter: () => ({ history: { replace: m.replace } }),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/hooks/use-ai-features", () => ({
  useAiFeatures: () => ({ isLoading: false, isEnabled: (key: string) => m.enabled && key === "ai_assistant" }),
}));
vi.mock("@/lib/ai/ai-client", () => ({
  sendAiMessage: m.send,
  listAiConversations: m.list,
  getAiConversation: m.get,
  deleteAiConversation: m.remove,
}));
vi.mock("@/lib/ai/agents/crm/crm-client", () => ({
  askCrmAgent: m.ask,
  decideCrmAction: m.decide,
  listCrmAgentRuns: vi.fn(async () => []),
  readPortalActionOutcome: vi.fn(),
}));
vi.mock("@/lib/ai/agents/manager/manager-client", () => ({
  runManagerPlan: m.runPlan,
  decideManagerPlan: m.decidePlan,
  listManagerPlans: vi.fn(async () => []),
}));
vi.mock("@/lib/ai/agents/marketing/marketing-client", () => ({ generateMarketing: m.generate }));
// Fără flux (ca pe un server mai vechi): panoul folosește singur calea obișnuită, cea verificată aici.
vi.mock("@/lib/ai/assistant/habi-stream-client", () => ({ openHabiStream: vi.fn(async () => ({ status: 404, chunks: null })), stopHabiStream: vi.fn(async () => undefined) }));

import { AiAgentBubble } from "./AiAgentBubble";
import { LegacyAssistantRedirect } from "./LegacyAssistantRedirect";
import { openAssistantWith, resetAssistantStore } from "./assistant-store";

const PROPERTY = "11111111-2222-4333-8444-555555555555";
const LEAD = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const roots: Root[] = [];
function unmountAll() {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.innerHTML = "";
}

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
const bubble = () => document.querySelector<HTMLButtonElement>('[data-testid="ai-agent-bubble"]');
const panel = () => document.querySelector('[data-testid="assistant-panel"]');
const suggestions = () =>
  [...document.querySelectorAll('[data-testid="assistant-suggestions"] button')].map((b) => b.textContent);
async function click(text: string) {
  const button = [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
  if (!button) throw new Error(`lipsește butonul ${text}`);
  await act(async () => {
    button.click();
  });
  await act(async () => {
    await Promise.resolve();
  });
}
async function openOn(path: string, search: Record<string, unknown> = {}) {
  m.path = path;
  m.search = search;
  await mount(<AiAgentBubble />);
  await act(async () => {
    bubble()?.click();
  });
}

beforeEach(() => {
  m.enabled = true;
  m.path = "/app";
  m.search = {};
  for (const fn of [m.replace, m.send, m.ask, m.decide, m.runPlan, m.decidePlan, m.generate, m.list, m.get, m.remove]) fn.mockReset();
  m.list.mockResolvedValue([]);
  m.get.mockResolvedValue([]);
  window.localStorage.clear();
  resetAssistantStore();
});
afterEach(unmountAll);

describe("bula asistentului AI", () => {
  it.each(["/app", "/app/calendar", `/app/properties/${PROPERTY}`, "/app/settings"])(
    "deschide panoul pe %s fără să părăsească pagina",
    async (path) => {
      await openOn(path);
      expect(panel()).not.toBeNull();
      expect(document.body.textContent).toContain("Conversație nouă");
      expect(document.body.textContent).toContain("Istoric");
      expect(document.querySelector('textarea[aria-label="Mesaj pentru Habi – asistentul AI"]')).not.toBeNull();
      expect(m.replace).not.toHaveBeenCalled();
    },
  );

  it("sugestiile diferă pe Acasă, proprietate și lead", async () => {
    await openOn("/app");
    expect(suggestions()).toEqual(["Ce am de făcut azi?", "Lead-uri fără revenire"]);
    unmountAll();
    resetAssistantStore();
    await openOn(`/app/properties/${PROPERTY}`);
    expect(suggestions()).toEqual(["Verifică anunțul", "Scrie descriere", "Postare pentru social media"]);
    unmountAll();
    resetAssistantStore();
    await openOn("/app/leads", { lead: LEAD });
    expect(suggestions()).toEqual(["Propune răspuns", "Ce proprietăți i se potrivesc?"]);
  });

  it("bula și panoul afișează „Habi – asistentul AI” și mesajul de întâmpinare", async () => {
    await mount(<AiAgentBubble />);
    expect(bubble()?.getAttribute("aria-label")).toBe("Deschide Habi – asistentul AI");
    // RB1: robotul întreg, fără text; replica „Cu ce te ajut?” e decorativă.
    expect(bubble()?.textContent).toBe("Cu ce te ajut?");
    await act(async () => {
      bubble()?.click();
    });
    expect(panel()?.querySelector("h2")?.textContent).toContain("Habi – asistentul AI");
    expect(panel()?.textContent).toContain("Salut, sunt Habi. Cu ce te ajut?");
    expect(document.body.textContent).not.toMatch(/Agentul AI|Asistent AI/);
  });

  it("textul venit din căutare ajunge în câmpul lui Habi și nu se trimite", async () => {
    await mount(<AiAgentBubble />);
    expect(panel()).toBeNull();
    await act(async () => {
      openAssistantWith("vile în Corbeanca");
    });
    expect(panel()).not.toBeNull();
    const field = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Mesaj pentru Habi – asistentul AI"]');
    expect(field?.value).toBe("vile în Corbeanca");
    for (const call of [m.send, m.ask, m.runPlan, m.generate]) expect(call).not.toHaveBeenCalled();
    expect(panel()?.textContent).toContain("Salut, sunt Habi. Cu ce te ajut?");
    expect(document.querySelectorAll("button[disabled]").length).toBe(0);
  });

  it("cât lucrează, panoul arată ce face Habi și butonul „Oprește”, nu o bulă goală", async () => {
    m.send.mockReturnValue(new Promise(() => {}));
    m.ask.mockReturnValue(new Promise(() => {}));
    await openOn("/app");
    await click("Ce am de făcut azi?");
    expect(panel()?.querySelector('[data-testid="habi-status"]')?.textContent).toBe("Mă gândesc");
    expect(panel()?.querySelector('[data-testid="habi-spoken"]')?.textContent).toBe("Mă gândesc…");
    expect(panel()?.querySelector('[data-testid="habi-live"]')).toBeNull();
    expect([...document.querySelectorAll("button")].some((button) => button.textContent?.trim() === "Oprește")).toBe(true);
  });

  it("agenție fără asistent → fără bulă", async () => {
    m.enabled = false;
    await mount(<AiAgentBubble />);
    expect(bubble()).toBeNull();
    expect(panel()).toBeNull();
  });

  it("o acțiune propusă nu se execută fără aprobare", async () => {
    // HA2: propunerea vine de la același asistent ca orice alt răspuns, nu de la o cale separată.
    m.send.mockResolvedValue({
      status: "ok",
      answer: "Am pregătit un follow-up.",
      warnings: [],
      conversationId: null,
      run: {
        id: "run-1",
        status: "suspended",
        proposalLabel: "Creează follow-up",
        approved: null,
        execution: null,
        proposal: {
          tool: "create_followup",
          argumentsJson: "{}",
          entity: { type: "lead", id: LEAD, label: "Ion Popescu" },
          changes: [{ field: "due", label: "Termen", from: null, to: "mâine" }],
          reason: "Lead fără contact de 7 zile.",
          assigneeLabel: null,
          dueAt: null,
        },
      },
    });
    m.decide.mockResolvedValue({
      ok: true,
      run: { id: "run-1", approved: true, execution: { ok: true, message: "Follow-up creat." } },
    });
    await openOn("/app");
    await click("Lead-uri fără revenire");
    expect(m.send).toHaveBeenCalledTimes(1);
    expect(m.send).toHaveBeenCalledWith({ data: expect.objectContaining({ message: "Ce lead-uri nu au primit follow-up?", home: true, shortcut: "no_followup" }) });
    expect(m.ask).not.toHaveBeenCalled();
    expect(document.querySelector('[data-testid="assistant-approval"]')).not.toBeNull();
    expect(document.body.textContent).toContain("Așteaptă aprobarea ta");
    expect(m.decide).not.toHaveBeenCalled();
    await click("Aprobă");
    expect(m.decide).toHaveBeenCalledWith({ data: { runId: "run-1", approved: true } });
    expect(document.body.textContent).toContain("Acțiune aprobată: Follow-up creat.");
    expect(document.querySelector('[data-testid="assistant-approval"]')).toBeNull();
  });

  it("textul de marketing folosește proprietatea curentă și rămâne propunere", async () => {
    m.generate.mockResolvedValue({
      status: "ok",
      run: { results: [{ content: { title: "Apartament luminos", body: "Descriere.", cta: null, hashtags: [] } }] },
    });
    await openOn(`/app/properties/${PROPERTY}`);
    await click("Scrie descriere");
    expect(m.generate).toHaveBeenCalledWith({
      data: expect.objectContaining({ propertyIds: [PROPERTY], contentType: "listing" }),
    });
    expect(document.body.textContent).toContain("Apartament luminos");
    expect(document.body.textContent).toContain("Nu a fost salvată pe proprietate.");
  });
});

describe("HA1: conversația ținută minte", () => {
  const CONVERSATION = "99999999-8888-4777-8666-555555555555";
  const OTHER = "99999999-8888-4777-8666-444444444444";

  it("la redeschidere arată conversația curentă", async () => {
    window.localStorage.setItem("habi:conversation", CONVERSATION);
    m.get.mockResolvedValue([
      { id: "m-1", role: "user", content: "Ce apartamente am în Militari?", createdAt: "2026-12-29T10:00:00Z", sources: [] },
      { id: "m-2", role: "assistant", content: "Ai trei apartamente.", createdAt: "2026-12-29T10:00:05Z", sources: [] },
    ]);
    await openOn("/app");
    await act(async () => { await Promise.resolve(); });
    expect(m.get).toHaveBeenCalledWith({ data: { conversationId: CONVERSATION } });
    expect(panel()?.textContent).toContain("Ce apartamente am în Militari?");
    expect(panel()?.textContent).toContain("Ai trei apartamente.");
    expect(panel()?.textContent).not.toContain("Salut, sunt Habi. Cu ce te ajut?");
  });

  it("o conversație care nu mai există nu se reia, iar fereastra rămâne goală", async () => {
    window.localStorage.setItem("habi:conversation", CONVERSATION);
    await openOn("/app");
    await act(async () => { await Promise.resolve(); });
    expect(panel()?.textContent).toContain("Salut, sunt Habi. Cu ce te ajut?");
    expect(window.localStorage.getItem("habi:conversation")).toBeNull();
  });

  it("întrebarea următoare merge în aceeași conversație, pe orice rută, până la „Conversație nouă”", async () => {
    m.send.mockResolvedValue({ status: "ok", answer: "Trei sarcini.", warnings: [], conversationId: CONVERSATION });
    await openOn("/app");
    await click("Lead-uri fără revenire");
    expect(m.send).toHaveBeenCalledWith({ data: expect.objectContaining({ conversationId: null, shortcut: "no_followup" }) });
    expect(window.localStorage.getItem("habi:conversation")).toBe(CONVERSATION);
    await click("Ce am de făcut azi?");
    expect(m.send).toHaveBeenLastCalledWith({ data: expect.objectContaining({ conversationId: CONVERSATION, shortcut: "daily" }) });
    expect(m.ask).not.toHaveBeenCalled();
    expect(m.runPlan).not.toHaveBeenCalled();
    await click("Conversație nouă");
    expect(window.localStorage.getItem("habi:conversation")).toBeNull();
    await click("Ce am de făcut azi?");
    expect(m.send).toHaveBeenLastCalledWith({ data: expect.objectContaining({ conversationId: null }) });
  });

  it("HA2: un mesaj scris liber pleacă la același asistent, cu pagina deschisă, de pe Acasă și de pe fișa unui lead", async () => {
    m.send.mockResolvedValue({ status: "ok", answer: "Unul singur.", warnings: [], conversationId: CONVERSATION });
    const type = async (text: string) => {
      const field = document.querySelector<HTMLTextAreaElement>('[data-testid="assistant-panel"] textarea');
      expect(field).not.toBeNull();
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
        setter?.call(field, text);
        field?.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await click("Trimite");
    };
    await openOn("/app");
    await type("Creează un follow-up pentru mâine și fă o analiză ACP");
    expect(m.send).toHaveBeenLastCalledWith({ data: expect.objectContaining({ message: "Creează un follow-up pentru mâine și fă o analiză ACP", home: true, leadId: null, shortcut: null }) });
    unmountAll();
    await openOn("/app/leads", { lead: LEAD });
    await type("și cel de 2 camere?");
    expect(m.send).toHaveBeenLastCalledWith({ data: expect.objectContaining({ message: "și cel de 2 camere?", home: false, leadId: LEAD, shortcut: null }) });
    expect(m.ask).not.toHaveBeenCalled();
    expect(m.runPlan).not.toHaveBeenCalled();
    expect(m.generate).not.toHaveBeenCalled();
  });

  it("o conversație se șterge numai după confirmare", async () => {
    m.list.mockResolvedValue([
      { id: CONVERSATION, title: "Apartamente în Militari", updatedAt: "2026-12-29T10:00:00Z" },
      { id: OTHER, title: "Lead-uri de azi", updatedAt: "2026-12-28T10:00:00Z" },
    ]);
    m.remove.mockResolvedValue({ ok: true });
    await openOn("/app");
    await click("Istoric");
    await vi.waitFor(async () => {
      await act(async () => { await Promise.resolve(); });
      expect(panel()?.textContent).toContain("Apartamente în Militari");
    });
    const trash = document.querySelector<HTMLButtonElement>('button[aria-label="Șterge conversația „Lead-uri de azi”"]');
    expect(trash).not.toBeNull();
    await act(async () => { trash?.click(); });
    expect(document.body.textContent).toContain("Ștergi conversația?");
    expect(m.remove).not.toHaveBeenCalled();
    await click("Șterge conversația");
    expect(m.remove).toHaveBeenCalledTimes(1);
    expect(m.remove).toHaveBeenCalledWith({ data: { conversationId: OTHER } });
  });
});

describe("rutele vechi", () => {
  it("redirecționează către pagina anterioară, cu panoul deschis", async () => {
    await mount(<AiAgentBubble />);
    m.path = "/app/ai-crm";
    await mount(<><AiAgentBubble /><LegacyAssistantRedirect /></>);
    expect(m.replace).toHaveBeenCalledWith("/app");
    expect(panel()).not.toBeNull();
  });
  it("păstrează pagina de pe care s-a venit", async () => {
    m.path = "/app/calendar";
    await mount(<AiAgentBubble />);
    m.path = "/app/ai-marketing";
    await mount(<LegacyAssistantRedirect />);
    expect(m.replace).toHaveBeenCalledWith("/app/calendar");
  });
  it.each(["ai", "ai-crm", "ai-manager", "ai-marketing"])("/app/%s nu mai are pagină proprie", (route) => {
    const source = readFileSync(`src/routes/_authenticated/app.${route}.tsx`, "utf8");
    expect(source).toContain("component: LegacyAssistantRedirect");
    expect(source).not.toMatch(/PageHeader|AiFeatureGate/);
  });
});

describe("layoutul aplicației", () => {
  it("montează bula AI pe toate paginile din /app", () => {
    const app = readFileSync("src/routes/_authenticated/app.tsx", "utf8");
    expect(app).not.toMatch(/Messenger/);
    expect(app).toMatch(/<AiAgentBubble owner=\{user\.userId\} \/>/);
  });
});
