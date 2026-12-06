// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WhatsappConversation } from "./WhatsappConversation";
import { getWhatsappConversation, sendWhatsappTextMessage } from "@/lib/whatsapp/messaging.functions";
import { markWhatsappConversationRead } from "@/lib/whatsapp/inbox.functions";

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
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const msg = (over: Record<string, unknown>) => ({ id: String(Math.random()), direction: "inbound", origin: "customer", body: "Bună", messageType: "text", templateName: null, status: "received", at: hoursAgo(1), error: null, ...over });

async function render(data: unknown) {
  vi.mocked(getWhatsappConversation).mockResolvedValue(data as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root!.render(<QueryClientProvider client={client}><WhatsappConversation target={{ contactId: "c1" }} /></QueryClientProvider>); });
  for (let i = 0; i < 20 && !container.querySelector("[data-whatsapp-conversation]"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  return container;
}
const button = (c: HTMLElement, text: string) => Array.from(c.querySelectorAll("button")).find((b) => b.textContent?.includes(text));

describe("WhatsappConversation", () => {
  it("în fereastra de 24 de ore: mesajele clientului la stânga, ale agentului la dreapta cu starea lor, iar „Trimite” trimite textul", async () => {
    vi.mocked(sendWhatsappTextMessage).mockResolvedValue({ ok: true, id: "m" } as never);
    const c = await render({ userId: "u1", connected: true, phone: "+40722111222", lastInboundAt: hoursAgo(1), messages: [
      msg({ body: "Mai este disponibil?" }),
      msg({ direction: "outbound", origin: "phone_app", body: "Da.", status: "delivered" }),
      msg({ direction: "outbound", origin: "app", body: "Vă aștept.", status: "read" }),
    ] });
    const rows = Array.from(c.querySelectorAll("[data-whatsapp-message]"));
    expect(rows.map((r) => r.getAttribute("data-whatsapp-message"))).toEqual(["inbound", "outbound", "outbound"]);
    expect(rows[0]!.className).toContain("justify-start");
    expect(rows[1]!.className).toContain("justify-end");
    expect(rows[1]!.textContent).toContain("de pe telefon");
    expect(rows[1]!.textContent).toContain("Livrat");
    expect(rows[2]!.textContent).toContain("Citit");
    expect(c.querySelector("[data-whatsapp-window-expired]")).toBeNull();

    const area = c.querySelector("textarea")!;
    expect(area.disabled).toBe(false);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, "Bună ziua!");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { button(c, "Trimite")!.click(); });
    expect(sendWhatsappTextMessage).toHaveBeenCalledWith({ data: { target: { contactId: "c1" }, text: "Bună ziua!" } });
  });

  it("în afara ferestrei: câmpul e dezactivat, apare mesajul și butonul „Alege șablon”", async () => {
    const c = await render({ userId: "u1", connected: true, phone: "+40722111222", lastInboundAt: hoursAgo(30), messages: [msg({ at: hoursAgo(30) })] });
    expect(c.querySelector("[data-whatsapp-window-expired]")?.textContent).toBe("Fereastra de 24 de ore a expirat. Trimite un șablon aprobat.");
    expect(c.querySelector("textarea")!.disabled).toBe(true);
    expect(button(c, "Trimite")!.disabled).toBe(true);
    expect(button(c, "Alege șablon")!.disabled).toBe(false);
  });

  it("fără WhatsApp conectat: trimite agentul în Setări → Integrări", async () => {
    const c = await render({ userId: "u1", connected: false, phone: "+40722111222", lastInboundAt: null, messages: [] });
    expect(c.querySelector("[data-whatsapp-not-connected]")?.textContent).toBe("Conectează WhatsApp în Setări → Integrări");
    expect(c.querySelector("textarea")).toBeNull();
  });

  it("conexiune prin cod QR: câmpul e mereu activ, fără blocarea de 24 de ore și fără șabloane, iar mesajele în curs arată „Se trimite…”", async () => {
    const c = await render({ userId: "u1", provider: "web_gateway", connected: true, phone: "+40722111222", lastInboundAt: null, messages: [
      msg({ direction: "outbound", origin: "app", status: "pending", body: "Revin imediat" }),
      msg({ direction: "outbound", origin: "app", status: "failed", body: "Altul" }),
    ] });
    expect(c.querySelector("[data-whatsapp-window-expired]")).toBeNull();
    expect((c.querySelector("textarea") as HTMLTextAreaElement).disabled).toBe(false);
    expect(button(c, "Alege șablon")).toBeUndefined();
    expect(c.querySelector('[data-whatsapp-status="pending"]')?.textContent).toContain("Se trimite…");
    expect(c.querySelector('[data-whatsapp-status="failed"]')?.textContent).toContain("Eșuat");
  });

  it("deschiderea conversației marchează citite mesajele primite necitite, o singură dată; fără necitite nu scrie nimic", async () => {
    await render({ userId: "u1", connected: true, phone: "+40722111222", lastInboundAt: hoursAgo(1), unread: 2, messages: [msg({}), msg({})] });
    expect(markWhatsappConversationRead).toHaveBeenCalledTimes(1);
    expect(markWhatsappConversationRead).toHaveBeenCalledWith({ data: { target: { contactId: "c1" } } });
    act(() => root!.unmount());
    root = null;
    vi.mocked(markWhatsappConversationRead).mockClear();
    await render({ userId: "u1", connected: true, phone: "+40722111222", lastInboundAt: hoursAgo(1), unread: 0, messages: [msg({})] });
    expect(markWhatsappConversationRead).not.toHaveBeenCalled();
  });
});
