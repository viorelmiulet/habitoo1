// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ connected: true, state: vi.fn(), load: vi.fn(), send: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: unknown }) => children }));
vi.mock("@/lib/whatsapp/whatsapp.functions", () => ({ getWhatsappContactState: m.state }));
vi.mock("@/lib/whatsapp/messaging.functions", () => ({ getWhatsappConversation: m.load, sendWhatsappTextMessage: m.send }));
vi.mock("@/lib/whatsapp/inbox.functions", () => ({ markWhatsappConversationRead: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/hooks/use-whatsapp-doorbell", () => ({ useWhatsappDoorbell: () => undefined, WHATSAPP_QUERY_ROOT: "whatsapp" }));
vi.mock("./WhatsappTemplatePicker", () => ({ WhatsappTemplatePicker: () => null }));

import { Button } from "@/components/ui/button";
import { closeWhatsappPanel, WHATSAPP_CONNECT_HINT, whatsappTargetFor } from "@/lib/whatsapp/contact";
import { WhatsappLink } from "./WhatsappLink";
import { WhatsappPanelHost } from "./WhatsappPanelHost";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | null = null;
const wait = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const TEXT = "Bună ziua! Am o proprietate potrivită: Apartament 2 camere, 95.000 EUR.";
const HREF = `https://wa.me/40722111222?text=${encodeURIComponent(TEXT)}`;

async function render(node: React.ReactNode) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { root?.render(<QueryClientProvider client={client}>{node}<WhatsappPanelHost /></QueryClientProvider>); });
  await wait();
  return host;
}

beforeEach(() => {
  m.connected = true;
  m.state.mockReset().mockImplementation(async () => ({ connected: m.connected }));
  m.load.mockReset().mockResolvedValue({ userId: "u1", provider: "web_gateway", connected: true, phone: "+40722111222", lastInboundAt: null, messages: [] });
  m.send.mockReset().mockResolvedValue({ ok: true, id: "x" });
});
afterEach(() => { act(() => { closeWhatsappPanel(); root?.unmount(); }); root = null; document.body.innerHTML = ""; });

describe("butonul WhatsApp către client", () => {
  it("conectat: fără href wa.me, deschide conversația din Habitoo cu textul pregătit, netrimis", async () => {
    const host = await render(
      <Button asChild variant="outline"><WhatsappLink href={HREF} leadId="11111111-1111-4111-8111-111111111111" phone="0722 111 222" text={TEXT}>WhatsApp</WhatsappLink></Button>,
    );
    expect(host.querySelector('a[href*="wa.me"]')).toBeNull();
    const btn = host.querySelector<HTMLButtonElement>("button[data-whatsapp-in-app]");
    expect(btn).not.toBeNull();
    await act(async () => { btn?.click(); });
    await wait();
    expect(m.load).toHaveBeenCalledWith({ data: { target: { leadId: "11111111-1111-4111-8111-111111111111" } } });
    const field = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Mesaj WhatsApp"]');
    expect(field?.value).toBe(TEXT);
    expect(m.send).not.toHaveBeenCalled();
  });

  it("conectat, în fișă: comută pe fila WhatsApp în loc de panou", async () => {
    const inPlace = vi.fn();
    const host = await render(<WhatsappLink href={HREF} contactId="22222222-2222-4222-8222-222222222222" onOpenInPlace={inPlace}>WhatsApp</WhatsappLink>);
    await act(async () => { host.querySelector<HTMLButtonElement>("button[data-whatsapp-in-app]")?.click(); });
    expect(inPlace).toHaveBeenCalledTimes(1);
    expect(m.load).not.toHaveBeenCalled();
    expect(document.querySelector("[data-whatsapp-panel]")).toBeNull();
  });

  it("conectat, doar număr: conversația se deschide după număr", async () => {
    const host = await render(<WhatsappLink href={HREF} phone="0722 111 222" text={TEXT}>WhatsApp</WhatsappLink>);
    await act(async () => { host.querySelector<HTMLButtonElement>("button[data-whatsapp-in-app]")?.click(); });
    await wait();
    expect(m.load).toHaveBeenCalledWith({ data: { target: { phone: "+40722111222" } } });
    expect(m.send).not.toHaveBeenCalled();
  });

  it("conectat, fără client identificabil: rămâne linkul wa.me", async () => {
    const host = await render(<WhatsappLink href={HREF} phone="12">WhatsApp</WhatsappLink>);
    expect(host.querySelector("a")?.getAttribute("href")).toBe(HREF);
    expect(whatsappTargetFor({ phone: "12" })).toBeNull();
  });

  it("neconectat: linkul wa.me rămâne, cu îndemnul de conectare", async () => {
    m.connected = false;
    const host = await render(<WhatsappLink href={HREF} leadId="11111111-1111-4111-8111-111111111111" text={TEXT}>WhatsApp</WhatsappLink>);
    const a = host.querySelector("a");
    expect(a?.getAttribute("href")).toBe(HREF);
    expect(a?.getAttribute("target")).toBe("_blank");
    expect(a?.getAttribute("title")).toBe(WHATSAPP_CONNECT_HINT);
    expect(WHATSAPP_CONNECT_HINT).toBe("Conectează WhatsApp în Setări → Integrări ca să scrii direct din Habitoo");
    expect(host.querySelector("button[data-whatsapp-in-app]")).toBeNull();
    await act(async () => { a?.addEventListener("click", (e) => e.preventDefault()); a?.click(); });
    expect(m.load).not.toHaveBeenCalled();
  });
});
