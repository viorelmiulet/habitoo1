// @vitest-environment jsdom
/** HR2: răspunsul lui Habi pe măsură ce este scris, în panoul de pe site. Fără rețea și fără AI: fluxul este simulat. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const m = vi.hoisted(() => ({ send: vi.fn(), get: vi.fn(), open: vi.fn(), stop: vi.fn(async () => undefined) }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/ai/ai-client", () => ({ sendAiMessage: m.send, listAiConversations: vi.fn(async () => []), getAiConversation: m.get, deleteAiConversation: vi.fn() }));
vi.mock("@/lib/ai/agents/crm/crm-client", () => ({ decideCrmAction: vi.fn(), listCrmAgentRuns: vi.fn(async () => []), readPortalActionOutcome: vi.fn() }));
vi.mock("@/lib/ai/agents/manager/manager-client", () => ({ decideManagerPlan: vi.fn(), listManagerPlans: vi.fn(async () => []) }));
vi.mock("@/lib/ai/agents/marketing/marketing-client", () => ({ generateMarketing: vi.fn() }));
vi.mock("@/lib/ai/assistant/habi-stream-client", () => ({ openHabiStream: m.open, stopHabiStream: m.stop }));

import { AiAssistantPanel } from "./AiAssistantPanel";
import { encodeHabiEvent, HABI_SAVED_TRIES, type HabiStreamEvent } from "@/lib/ai/assistant/habi-stream";

/** Un flux pe care testul îl hrănește linie cu linie și îl poate rupe. */
function feed() {
  const waiting: ((step: IteratorResult<Uint8Array>) => void)[] = [];
  const ready: IteratorResult<Uint8Array>[] = [];
  let broken: Error | null = null;
  let fail: ((error: Error) => void) | null = null;
  const give = (step: IteratorResult<Uint8Array>) => {
    const next = waiting.shift();
    if (next) next(step);
    else ready.push(step);
  };
  const chunks: AsyncIterable<Uint8Array> = {
    [Symbol.asyncIterator]: () => ({
      next: () =>
        new Promise<IteratorResult<Uint8Array>>((resolve, reject) => {
          const step = ready.shift();
          if (step) return resolve(step);
          if (broken) return reject(broken);
          waiting.push(resolve);
          fail = reject;
        }),
    }),
  };
  return {
    chunks,
    send: (event: HabiStreamEvent) => give({ done: false, value: new TextEncoder().encode(encodeHabiEvent(event)) }),
    end: () => give({ done: true, value: undefined }),
    drop: () => {
      broken = new Error("legătura a căzut");
      waiting.shift();
      fail?.(broken);
    },
  };
}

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
        <AiAssistantPanel open onOpenChange={() => undefined} page={{ kind: "other", propertyId: null, leadId: null, contactId: null }} />
      </QueryClientProvider>,
    );
  });
}
const tick = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const button = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === name);
async function ask(text: string) {
  const field = document.querySelector<HTMLTextAreaElement>("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { button("Trimite")!.click(); });
  await tick();
}
const QUESTION = "Ce lead-uri am în Florești?";
const answerBubbles = () => [...document.querySelectorAll(".habi-msg.bg-muted")].map((node) => node.textContent);
const questions = () => [...document.querySelectorAll(".habi-msg.bg-navy")].map((node) => node.textContent);

beforeEach(() => {
  window.matchMedia = (() => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
  window.localStorage.clear();
  m.get.mockResolvedValue([]);
});
afterEach(() => {
  act(() => { for (const root of roots.splice(0)) root.unmount(); });
  document.body.innerHTML = "";
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("HR2: răspunsul apare pe măsură ce este scris", () => {
  it("starea vine imediat, textul crește bucată cu bucată, iar propunerea și avertismentele apar după textul întreg", async () => {
    const stream = feed();
    m.open.mockResolvedValue({ status: 200, chunks: stream.chunks });
    await open();
    await ask(QUESTION);
    expect(q("habi-status")?.textContent).toBe("Mă gândesc");
    expect(m.open.mock.calls[0]?.[0]).toMatchObject({ surface: "web", message: QUESTION, conversationId: null });
    expect(m.open.mock.calls[0]?.[0].newConversationId).toMatch(/^[0-9a-f-]{36}$/);

    stream.send({ t: "status", text: "Mă uit la lead-uri…" });
    await tick();
    expect(q("habi-status")?.textContent).toBe("Mă uit la lead-uri");
    expect(q("habi-spoken")?.textContent).toBe("Mă uit la lead-uri…");
    expect(q("habi-live")).toBeNull();

    stream.send({ t: "text", d: "Ai două lead-uri: " });
    await tick();
    expect(q("habi-live")?.textContent).toBe("Ai două lead-uri: ");
    // Starea dispare când începe textul; cititorul de ecran nu primește bucățile.
    expect(q("habi-status")).toBeNull();
    expect(q("habi-live")?.getAttribute("aria-hidden")).toBe("true");
    expect(q("habi-spoken")?.textContent).toBe("Habi scrie răspunsul.");

    // O legătură tăiată în două nu apare ca semne: numele ei, apoi legătura întreagă, în același loc.
    stream.send({ t: "text", d: "[Ana Pop](/app/leads?lead=aaaaaaaa-bbbb-4ccc-8ddd-eee" });
    await tick();
    expect(q("habi-live")?.textContent).toBe("Ai două lead-uri: Ana Pop");
    expect(q("habi-live")?.querySelector("a")).toBeNull();
    stream.send({ t: "text", d: "eeeeeeeee) și Dan." });
    await tick();
    expect(q("habi-live")?.textContent).toBe("Ai două lead-uri: Ana Pop și Dan.");
    expect(q("habi-live")?.querySelector("a")?.getAttribute("href")).toBe("/app/leads?lead=aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee");
    expect(document.querySelector('[data-testid="assistant-approval"]')).toBeNull();

    const full = "Ai două lead-uri: [Ana Pop](/app/leads?lead=aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee) și Dan.";
    stream.send({
      t: "done",
      result: {
        status: "ok", answer: full, warnings: ["Nimic nu a fost executat încă: acțiunea propusă așteaptă aprobarea ta."], conversationId: "99999999-8888-4777-8666-555555555555",
        run: {
          id: "run-1", status: "suspended", proposalLabel: "Sarcină nouă", approved: null, execution: null,
          proposal: {
            tool: "create_task", argumentsJson: "{}", entity: { type: "lead", id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", label: "Dan Inventat" },
            changes: [{ field: "due", label: "Termen", from: null, to: "mâine" }], reason: "Lead fără contact.", assigneeLabel: null, dueAt: null,
            precondition: null, risk: "low", warnings: [],
          },
        },
      },
    });
    await tick();
    expect(q("habi-live")).toBeNull();
    // Propunerea cu „Aprobă” și „Respinge” apare abia acum, după textul întreg.
    expect(document.querySelector('[data-testid="assistant-approval"]')).not.toBeNull();
    expect(button("Aprobă")).toBeDefined();
    expect(button("Respinge")).toBeDefined();
    expect(answerBubbles()).toHaveLength(1);
    expect(answerBubbles()[0]).toContain("Ai două lead-uri: Ana Pop și Dan.");
    expect(answerBubbles()[0]).toContain("Nimic nu a fost executat încă");
    // Răspunsul întreg este anunțat o singură dată, la final.
    expect(q("habi-spoken")?.textContent).toBe(full);
    expect(button("Oprește")).toBeUndefined();
    expect(m.send).not.toHaveBeenCalled();
    expect(questions()).toEqual([QUESTION]);
  });

  it("textul scris înaintea unei citiri nu este răspunsul: dispare și revine starea", async () => {
    const stream = feed();
    m.open.mockResolvedValue({ status: 200, chunks: stream.chunks });
    await open();
    await ask(QUESTION);
    stream.send({ t: "text", d: "Mă uit acum." });
    await tick();
    expect(q("habi-live")?.textContent).toBe("Mă uit acum.");
    stream.send({ t: "reset" });
    stream.send({ t: "status", text: "Verific portalurile…" });
    await tick();
    expect(q("habi-live")).toBeNull();
    expect(q("habi-status")?.textContent).toBe("Verific portalurile");
  });

  it("„Oprește” anunță serverul, închide fluxul și lasă în conversație ce s-a scris, marcat ca oprit", async () => {
    const stream = feed();
    let signal: AbortSignal | null = null;
    m.open.mockImplementation(async (_body: unknown, given: AbortSignal) => {
      signal = given;
      given.addEventListener("abort", () => stream.drop());
      return { status: 200, chunks: stream.chunks };
    });
    await open();
    await ask(QUESTION);
    stream.send({ t: "text", d: "Ai două lead-uri în **Flo" });
    await tick();
    await act(async () => { button("Oprește")!.click(); });
    await tick();
    expect(m.stop).toHaveBeenCalledTimes(1);
    expect(m.stop).toHaveBeenCalledWith(m.open.mock.calls[0]?.[0].turnId);
    expect((signal as AbortSignal | null)?.aborted).toBe(true);
    expect(answerBubbles()).toEqual(["Ai două lead-uri în FloRăspuns oprit."]);
    expect(document.querySelector('[role="alert"]')).toBeNull();
    // Nici a doua întrebare, nici calea veche, nici căutarea răspunsului salvat.
    expect(m.send).not.toHaveBeenCalled();
    expect(m.get).not.toHaveBeenCalled();
    expect(questions()).toEqual([QUESTION]);
    expect(button("Trimite")).toBeDefined();
  });

  it("legătura căzută la mijloc: ecranul cere răspunsul salvat și nu trimite întrebarea a doua oară", async () => {
    const stream = feed();
    m.open.mockResolvedValue({ status: 200, chunks: stream.chunks });
    await open();
    await ask(QUESTION);
    const conversation = m.open.mock.calls[0]?.[0].newConversationId as string;
    stream.send({ t: "text", d: "Ai două" });
    await tick();
    m.get.mockResolvedValue([
      { id: "1", role: "user", content: QUESTION, createdAt: "", sources: [] },
      { id: "2", role: "assistant", content: "Ai două lead-uri în Florești.", createdAt: "", sources: [] },
    ]);
    stream.drop();
    await tick();
    await tick();
    expect(m.get).toHaveBeenCalledWith({ data: { conversationId: conversation } });
    expect(answerBubbles()).toEqual(["Ai două lead-uri în Florești."]);
    expect(m.send).not.toHaveBeenCalled();
    expect(m.open).toHaveBeenCalledTimes(1);
    expect(questions()).toEqual([QUESTION]);
  });

  it("legătură căzută și niciun răspuns salvat: eroarea cu „Încearcă din nou”, care retrimite aceeași întrebare în aceeași conversație", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
    const stream = feed();
    m.open.mockResolvedValueOnce({ status: 200, chunks: stream.chunks });
    await open();
    const field = document.querySelector<HTMLTextAreaElement>("textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, QUESTION);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { button("Trimite")!.click(); });
    await flush();
    stream.drop();
    for (let attempt = 0; attempt <= HABI_SAVED_TRIES; attempt += 1) await flush();
    expect(m.get).toHaveBeenCalledTimes(HABI_SAVED_TRIES);
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Legătura s-a întrerupt înainte ca răspunsul să ajungă.");
    expect(m.send).not.toHaveBeenCalled();

    const again = feed();
    m.open.mockResolvedValueOnce({ status: 200, chunks: again.chunks });
    await act(async () => { button("Încearcă din nou")!.click(); });
    await flush();
    again.send({ t: "done", result: { status: "ok", answer: "Ai două lead-uri.", warnings: [], conversationId: m.open.mock.calls[0]?.[0].newConversationId } });
    await flush();
    expect(m.open).toHaveBeenCalledTimes(2);
    // Aceeași conversație și aceeași întrebare: serverul nu o salvează a doua oară, iar ecranul nu o arată de două ori.
    expect(m.open.mock.calls[1]?.[0]).toMatchObject({ message: QUESTION, newConversationId: m.open.mock.calls[0]?.[0].newConversationId });
    expect(questions()).toEqual([QUESTION]);
    expect(answerBubbles()).toEqual(["Ai două lead-uri."]);
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it("furnizor ocupat: eroarea serverului apare cu „Încearcă din nou”, fără text rămas pe ecran", async () => {
    const stream = feed();
    m.open.mockResolvedValue({ status: 200, chunks: stream.chunks });
    await open();
    await ask(QUESTION);
    stream.send({ t: "text", d: "Ai" });
    stream.send({ t: "reset" });
    stream.send({ t: "done", result: { status: "failed", answer: "", warnings: [], conversationId: null, message: "Serviciul AI este momentan aglomerat. Încearcă din nou în câteva minute." } });
    await tick();
    expect(q("habi-live")).toBeNull();
    expect(answerBubbles()).toEqual([]);
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Serviciul AI este momentan aglomerat.");
    expect(button("Încearcă din nou")).toBeDefined();
  });

  it("server fără flux (mai vechi): panoul trece singur la calea de acum, cu aceeași conversație", async () => {
    m.open.mockResolvedValue({ status: 404, chunks: null });
    m.send.mockResolvedValue({ status: "ok", answer: "Ai două lead-uri.", warnings: [], conversationId: "99999999-8888-4777-8666-555555555555" });
    await open();
    await ask(QUESTION);
    expect(m.send).toHaveBeenCalledTimes(1);
    expect(m.send.mock.calls[0]?.[0].data).toMatchObject({ message: QUESTION, newConversationId: m.open.mock.calls[0]?.[0].newConversationId });
    expect(answerBubbles()).toEqual(["Ai două lead-uri."]);
  });

  it("ecranul coboară singur numai dacă utilizatorul este deja jos", async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    const stream = feed();
    m.open.mockResolvedValue({ status: 200, chunks: stream.chunks });
    await open();
    await ask(QUESTION);
    stream.send({ t: "text", d: "Prima parte. " });
    await tick();
    const before = scrolled.mock.calls.length;
    expect(before).toBeGreaterThan(0);
    // Utilizatorul urcă să recitească: textul nou nu-l mai trage în jos.
    const list = q("habi-live")!.parentElement!;
    Object.defineProperties(list, { scrollHeight: { value: 2000, configurable: true }, clientHeight: { value: 500, configurable: true }, scrollTop: { value: 300, configurable: true, writable: true } });
    await act(async () => { list.dispatchEvent(new Event("scroll", { bubbles: true })); });
    stream.send({ t: "text", d: "A doua parte." });
    await tick();
    expect(q("habi-live")?.textContent).toBe("Prima parte. A doua parte.");
    expect(scrolled.mock.calls.length).toBe(before);
    // Revine jos: urmărirea reîncepe.
    (list as unknown as { scrollTop: number }).scrollTop = 1500;
    await act(async () => { list.dispatchEvent(new Event("scroll", { bubbles: true })); });
    stream.send({ t: "text", d: " A treia." });
    await tick();
    expect(scrolled.mock.calls.length).toBeGreaterThan(before);
  });
});
