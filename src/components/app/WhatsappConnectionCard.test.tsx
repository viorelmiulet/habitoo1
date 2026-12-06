// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WhatsappConnectionCard } from "./WhatsappConnectionCard";
import { getWhatsappOverview } from "@/lib/whatsapp/whatsapp.functions";

vi.mock("@tanstack/react-start", async (original) => ({
  ...await original<typeof import("@tanstack/react-start")>(),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: unknown; to: string }) => <a href={to}>{children as never}</a> }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
vi.mock("@/lib/whatsapp/whatsapp.functions", () => ({
  getWhatsappOverview: vi.fn(),
  completeWhatsappSignup: vi.fn(),
  disconnectWhatsappConnection: vi.fn(),
  logWhatsappSignupSession: vi.fn(),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | null = null;
afterEach(() => {
  const mounted = root;
  if (mounted) act(() => mounted.unmount());
  root = null;
  Reflect.deleteProperty(window, "FB");
  document.body.innerHTML = "";
  document.head.querySelectorAll("script").forEach((s) => s.remove());
  vi.clearAllMocks();
});

async function render(data: unknown) {
  vi.mocked(getWhatsappOverview).mockResolvedValue(data as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = document.createElement("div");
  document.body.append(container);
  const mounted = createRoot(container);
  root = mounted;
  await act(async () => { mounted.render(<QueryClientProvider client={client}><WhatsappConnectionCard /></QueryClientProvider>); });
  for (let i = 0; i < 20 && !container.querySelector("[data-whatsapp-card]"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  return container;
}
const button = (c: HTMLElement, text: string) => Array.from(c.querySelectorAll("button")).find((b) => b.textContent?.includes(text));

describe("WhatsappConnectionCard", () => {
  it("fără secrete arată mesajul de neconfigurat, fără eroare și fără să încarce Facebook", async () => {
    const c = await render({ configured: false, appId: null, configId: null, graphVersion: "v26.0", connection: null });
    expect(c.querySelector("[data-whatsapp-unconfigured]")?.textContent).toBe("Integrarea WhatsApp nu este încă configurată");
    const b = button(c, "Conectează WhatsApp");
    if (!b) throw new Error("Missing connect button");
    expect(b.disabled).toBe(true);
    act(() => b.click());
    expect(document.head.querySelector('script[src*="connect.facebook.net"]')).toBeNull();
    const { toast } = await import("@/components/ui/sonner");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("configurat și neconectat: buton activ, fără mesajul de neconfigurat", async () => {
    const c = await render({ configured: true, appId: "1", configId: "2", graphVersion: "v26.0", connection: null });
    expect(c.querySelector("[data-whatsapp-unconfigured]")).toBeNull();
    expect(button(c, "Conectează WhatsApp")?.disabled).toBe(false);
  });

  it("conectat: arată numărul, numele și „Deconectează”", async () => {
    const c = await render({ configured: true, appId: "1", configId: "2", graphVersion: "v26.0",
      connection: { status: "connected", displayPhoneNumber: "+40 722 111 222", displayName: "Agenția Test", connectedAt: null, lastError: null } });
    expect(c.querySelector("[data-whatsapp-number]")?.textContent).toBe("+40 722 111 222");
    expect(c.textContent).toContain("Agenția Test");
    expect(button(c, "Deconectează")).toBeTruthy();
    expect(button(c, "Conectează WhatsApp")).toBeUndefined();
  });

  it("click uses the Habitoo app, initializes once before login and passes the signup configuration", async () => {
    const order: string[] = [];
    const fb = { init: vi.fn(() => order.push("init")), login: vi.fn(() => order.push("login")) };
    Object.assign(window, { FB: fb });
    const c = await render({ configured: true, appId: "obsolete-id", configId: "1630245145029589", graphVersion: "v26.0", connection: null });
    const b = button(c, "Conectează WhatsApp");
    if (!b) throw new Error("Missing connect button");
    act(() => b.click());
    expect(order).toEqual(["init", "login"]);
    expect(fb.init).toHaveBeenCalledTimes(1);
    expect(fb.init).toHaveBeenCalledWith({ appId: "1074962072209272", autoLogAppEvents: true, xfbml: false, version: "v26.0" });
    expect(fb.login).toHaveBeenCalledWith(expect.any(Function), {
      config_id: "1630245145029589", response_type: "code", override_default_response_type: true,
      extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
    });
  });
});
