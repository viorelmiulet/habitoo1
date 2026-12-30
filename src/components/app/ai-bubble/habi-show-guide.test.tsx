// @vitest-environment jsdom
/**
 * TR2 — în conversație, Habi răspunde din textele ghidurilor și poate porni ghidul paginii prin butonul „Arată-mi”.
 * Fără rețea și fără AI: răspunsul este inventat.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const m = vi.hoisted(() => ({
  send: vi.fn(),
  get: vi.fn(),
  open: vi.fn(),
  launchable: ["calendar"] as string[],
  launched: [] as string[],
  closed: 0,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/ai/ai-client", () => ({ sendAiMessage: m.send, listAiConversations: vi.fn(async () => []), getAiConversation: m.get, deleteAiConversation: vi.fn() }));
vi.mock("@/lib/ai/agents/crm/crm-client", () => ({ decideCrmAction: vi.fn(), listCrmAgentRuns: vi.fn(async () => []), readPortalActionOutcome: vi.fn() }));
vi.mock("@/lib/ai/agents/manager/manager-client", () => ({ decideManagerPlan: vi.fn(), listManagerPlans: vi.fn(async () => []) }));
vi.mock("@/lib/ai/agents/marketing/marketing-client", () => ({ generateMarketing: vi.fn() }));
vi.mock("@/lib/ai/assistant/habi-stream-client", () => ({ openHabiStream: m.open, stopHabiStream: vi.fn(async () => undefined) }));
vi.mock("@/components/app/page-guide-context", () => ({
  useOnboardingTour: () => ({
    canLaunch: (id: string) => m.launchable.includes(id),
    launch: (id: string) => {
      m.launched.push(id);
      return true;
    },
  }),
}));

import { AiAssistantPanel } from "./AiAssistantPanel";
import { helpIndexFor, helpSources, searchHelp } from "@/lib/ai/assistant/help";
import { defaultAiFeatureMap } from "@/lib/ai/features/keys";

const roots: Root[] = [];
async function open() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push(root);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <AiAssistantPanel open onOpenChange={(next) => { if (!next) m.closed += 1; }} page={{ kind: "other", propertyId: null, leadId: null, contactId: null }} />
      </QueryClientProvider>,
    );
  });
}
const tick = (ms = 0) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
async function ask(text: string) {
  const field = document.querySelector<HTMLTextAreaElement>("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Trimite")!.click(); });
  await tick();
  await tick();
}
const shows = () => [...document.querySelectorAll<HTMLButtonElement>('[data-testid="habi-show-guide"]')];

beforeEach(() => {
  window.matchMedia = (() => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
  window.localStorage.clear();
  Object.assign(m, { launchable: ["calendar"], launched: [], closed: 0 });
  m.get.mockResolvedValue([]);
  // Fără flux: răspunsul vine pe calea obișnuită.
  m.open.mockResolvedValue({ status: 404, chunks: null });
});
afterEach(() => {
  act(() => { for (const root of roots.splice(0)) root.unmount(); });
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

describe("TR2 — „Arată-mi” în conversația cu Habi", () => {
  it("un răspuns dat din ghidul unei pagini primește butonul, iar apăsarea închide fereastra și pornește ghidul", async () => {
    // Ce ar trimite instrumentul de ajutor pentru această întrebare: același ghid, aceleași texte.
    const found = searchHelp(helpIndexFor("agent", defaultAiFeatureMap()), "cum programez o vizionare in calendar").filter((guide) => guide.id === "calendar");
    expect(found).toHaveLength(1);
    m.send.mockResolvedValue({ status: "ok", answer: `Din Calendar: ${found[0]!.steps.at(-1)!.text}`, warnings: [], conversationId: null, sources: helpSources(found) });
    await open();
    await ask("Cum programez o vizionare?");
    expect(document.body.textContent).toContain("Apeși „Activitate nouă”, alegi „Vizionare”, proprietatea, clientul și ora.");
    expect(shows()).toHaveLength(1);
    expect(shows()[0]!.textContent).toBe("Arată-mi");
    expect(shows()[0]!.getAttribute("aria-label")).toBe("Arată-mi: Calendar");
    await act(async () => { shows()[0]!.click(); });
    await tick(10);
    expect(m.closed).toBe(1);
    expect(m.launched).toEqual(["calendar"]);
  });

  it("fără buton când ghidul nu poate fi arătat de aici sau când răspunsul nu vine dintr-un ghid", async () => {
    m.send.mockResolvedValue({ status: "ok", answer: "În fila Publicare.", warnings: [], conversationId: null, sources: [{ type: "guide", id: "property-publishing", label: "Fila Publicare" }, { type: "property", id: "p-1", label: "HB-0001" }] });
    await open();
    await ask("Cum public?");
    expect(document.body.textContent).toContain("În fila Publicare.");
    expect(shows()).toHaveLength(0);
    m.send.mockResolvedValue({ status: "ok", answer: "Ai două lead-uri.", warnings: [], conversationId: null });
    await ask("Ce lead-uri am?");
    expect(shows()).toHaveLength(0);
  });

  it("două ghiduri care pot fi arătate își spun numele pe buton", async () => {
    m.launchable = ["calendar", "activities"];
    m.send.mockResolvedValue({ status: "ok", answer: "Din Calendar sau din Activități.", warnings: [], conversationId: null, sources: [{ type: "guide", id: "calendar", label: "Calendar" }, { type: "guide", id: "activities", label: "Activități" }] });
    await open();
    await ask("Unde văd programul?");
    expect(shows().map((b) => b.textContent)).toEqual(["Arată-mi: Calendar", "Arată-mi: Activități"]);
  });
});
