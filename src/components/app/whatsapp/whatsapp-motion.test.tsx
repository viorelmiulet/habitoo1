// @vitest-environment jsdom
import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PulseBadge, useFlipList } from "@/components/motion";
import { WhatsappConversation } from "./WhatsappConversation";
import { getWhatsappConversation } from "@/lib/whatsapp/messaging.functions";

vi.mock("@tanstack/react-start", async (original) => ({
  ...await original<typeof import("@tanstack/react-start")>(),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: unknown; to: string }) => <a href={to}>{children as never}</a> }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
vi.mock("@/hooks/use-whatsapp-doorbell", () => ({ WHATSAPP_QUERY_ROOT: "whatsapp", useWhatsappDoorbell: vi.fn() }));
vi.mock("@/lib/whatsapp/messaging.functions", () => ({
  getWhatsappConversation: vi.fn(),
  sendWhatsappTextMessage: vi.fn(),
  sendWhatsappTemplateMessage: vi.fn(),
  listWhatsappTemplates: vi.fn(),
}));
vi.mock("@/lib/whatsapp/inbox.functions", () => ({ markWhatsappConversationRead: vi.fn(async () => ({ ok: true })) }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | null = null;
let reduced = false;
window.matchMedia = ((query: string) => ({ matches: reduced && query.includes("reduce") })) as unknown as typeof window.matchMedia;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  reduced = false;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

const at = new Date(Date.now() - 3600_000).toISOString();
const msg = (id: string, over: Record<string, unknown> = {}) => ({ id, direction: "inbound", origin: "customer", body: `Mesaj ${id}`, messageType: "text", templateName: null, status: "received", at, error: null, ...over });
const view = (messages: unknown[]) => ({ userId: "u1", provider: "web_gateway", connected: true, phone: "+40722111222", lastInboundAt: at, unread: 0, messages });
const mount = (node: React.ReactNode) => {
  const c = document.createElement("div");
  document.body.append(c);
  root = createRoot(c);
  act(() => root!.render(node));
  return c;
};

describe("mesaje WhatsApp animate", () => {
  it("istoricul de la deschidere nu primește clasa de intrare; un mesaj nou o primește, iar bifa se animă doar la schimbarea stării", async () => {
    vi.mocked(getWhatsappConversation).mockResolvedValue(view([msg("a"), msg("b", { direction: "outbound", origin: "app", status: "sent" })]) as never);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const c = mount(<QueryClientProvider client={client}><WhatsappConversation target={{ contactId: "c1" }} /></QueryClientProvider>);
    for (let i = 0; i < 20 && !c.querySelector("[data-whatsapp-conversation]"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    const refresh = async () => {
      await act(async () => { await client.refetchQueries({ queryKey: ["whatsapp"] }); });
      await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    };
    const rows = () => Array.from(c.querySelectorAll<HTMLElement>("[data-whatsapp-message]"));
    expect(rows()).toHaveLength(2);
    expect(c.querySelector(".msg-in")).toBeNull();
    expect(c.querySelector(".check-pop")).toBeNull();

    // Sosește un mesaj primit și unul trimis; mesajul vechi trimis devine „Livrat”.
    vi.mocked(getWhatsappConversation).mockResolvedValue(view([msg("a"), msg("b", { direction: "outbound", origin: "app", status: "delivered" }), msg("c"), msg("d", { direction: "outbound", origin: "app", status: "pending" })]) as never);
    await refresh();
    expect(rows().map((r) => r.classList.contains("msg-in"))).toEqual([false, false, true, true]);
    expect(rows()[1]!.querySelector('[data-whatsapp-status="delivered"] .check-pop')).not.toBeNull();
    expect(rows()[3]!.querySelector(".check-pop")).toBeNull();

    // Apoi „Citit”: bifa se animă din nou; mesajele rămân aceleași, fără intrări noi.
    vi.mocked(getWhatsappConversation).mockResolvedValue(view([msg("a"), msg("b", { direction: "outbound", origin: "app", status: "read" }), msg("c"), msg("d", { direction: "outbound", origin: "app", status: "sent" })]) as never);
    await refresh();
    expect(rows()[1]!.querySelector('[data-whatsapp-status="read"] .check-pop')).not.toBeNull();
    expect(rows()[3]!.querySelector('[data-whatsapp-status="sent"] .check-pop')).not.toBeNull();
    expect(rows().map((r) => r.classList.contains("msg-in"))).toEqual([false, false, true, true]);
  });

  it("contorul pulsează doar la creștere, nu la prima valoare încărcată și nu la scădere", () => {
    const c = mount(<PulseBadge count={0} live={false} />);
    const badge = () => c.querySelector("span");
    expect(badge()).toBeNull();
    act(() => root!.render(<PulseBadge count={3} live />));
    expect(badge()!.textContent).toBe("3");
    expect(badge()!.classList.contains("badge-pulse")).toBe(false);
    act(() => root!.render(<PulseBadge count={4} live />));
    expect(badge()!.classList.contains("badge-pulse")).toBe(true);
    const pulsed = badge();
    act(() => root!.render(<PulseBadge count={2} live />));
    expect(badge()).toBe(pulsed); // scăderea nu repornește animația
    act(() => root!.render(<PulseBadge count={0} live />));
    expect(badge()).toBeNull();
    act(() => root!.render(<PulseBadge count={1} live />));
    expect(badge()!.classList.contains("badge-pulse")).toBe(true);
    expect(badge()).not.toBe(pulsed); // de la zero la unu pulsează din nou
  });

  function Rows({ order, search = "" }: { order: string[]; search?: string }) {
    const ref = useRef<HTMLUListElement>(null);
    useFlipList(ref, order.join("|"), search);
    return <ul ref={ref}>{order.map((k) => <li key={k} data-flip-key={k}>{k}</li>)}</ul>;
  }
  const withOffsets = () => vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
    return Array.from(this.parentElement?.children ?? []).indexOf(this) * 56;
  });

  it("conversația care primește un mesaj urcă în listă doar prin transform; căutarea și mișcarea redusă nu animă", () => {
    const spy = withOffsets();
    const c = mount(<Rows order={["a", "b", "c"]} />);
    const li = (k: string) => c.querySelector<HTMLElement>(`[data-flip-key="${k}"]`)!;
    expect(c.querySelector(".flip-play, .flip-from")).toBeNull();
    act(() => root!.render(<Rows order={["c", "a", "b"]} />));
    expect(li("c").classList.contains("flip-play")).toBe(true);
    expect(li("c").style.getPropertyValue("--flip-y")).toBe("112px");
    expect(li("c").dataset["flipUp"]).toBe("");
    expect(li("a").style.getPropertyValue("--flip-y")).toBe("-56px");
    expect(li("c").style.transform).toBe("");
    act(() => { li("c").dispatchEvent(Object.assign(new Event("transitionend"), { propertyName: "transform" })); });
    expect(li("c").classList.contains("flip-play")).toBe(false);

    act(() => { for (const k of ["a", "b"]) li(k).dispatchEvent(Object.assign(new Event("transitionend"), { propertyName: "transform" })); });
    act(() => root!.render(<Rows order={["b"]} search="b" />));
    expect(c.querySelector(".flip-play, .flip-from")).toBeNull();

    act(() => root!.render(<Rows order={["a", "b", "c"]} search="" />));
    reduced = true;
    act(() => root!.render(<Rows order={["c", "b", "a"]} />));
    expect(c.querySelector(".flip-play, .flip-from")).toBeNull();
    spy.mockRestore();
  });

  it("clasele noi folosesc tokenii comuni și sunt oprite la mișcare redusă", () => {
    const css = readFileSync("src/styles.css", "utf8");
    const crm = css.slice(css.indexOf("/* motion-crm:start"), css.indexOf("/* motion-crm:end */"));
    expect(crm).toContain(".msg-in { animation: page-in var(--dur-fast) var(--ease-out) var(--delay, 0ms) both; }");
    expect(crm).toContain(".badge-pulse { animation: badge-pulse var(--dur-base) var(--ease-out) 1; }");
    expect(crm).toContain("[data-flip-key].flip-play { transform: none; transition: transform var(--dur-base) var(--ease-out); }");
    const reducedCss = crm.slice(crm.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reducedCss).toContain(".msg-in, .badge-pulse { animation: none; opacity: 1; transform: none; }");
    expect(reducedCss).toContain("[data-flip-key].flip-from, [data-flip-key].flip-play { transform: none; transition: none; }");
  });
});
