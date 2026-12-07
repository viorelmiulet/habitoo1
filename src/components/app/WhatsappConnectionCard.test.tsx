// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WhatsappConnectionCard } from "./WhatsappConnectionCard";
import { connectWhatsappGateway, disconnectWhatsappGateway, getWhatsappOverview } from "@/lib/whatsapp/whatsapp.functions";
import { WHATSAPP_ERROR_MESSAGES, WHATSAPP_OFFICIAL_ENABLED } from "@/lib/whatsapp/messages";
import { WhatsappError, startOfficialConnection } from "@/lib/whatsapp/whatsapp.server";

vi.mock("@tanstack/react-start", async (original) => ({
  ...await original<typeof import("@tanstack/react-start")>(),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: unknown; to: string }) => <a href={to}>{children as never}</a> }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
vi.mock("@/lib/whatsapp/signup", () => ({ loadWhatsappSdk: vi.fn(async () => ({})), loginWhatsapp: vi.fn(), WHATSAPP_APP_ID: "1074962072209272" }));
vi.mock("@/lib/whatsapp/whatsapp.functions", () => ({
  getWhatsappOverview: vi.fn(),
  completeWhatsappSignup: vi.fn(),
  disconnectWhatsappConnection: vi.fn(),
  disconnectWhatsappGateway: vi.fn(),
  logWhatsappSignupSession: vi.fn(async () => ({ ok: true })),
  connectWhatsappGateway: vi.fn(async () => ({ ok: true, status: "pending_qr" })),
  getWhatsappGatewayStatus: vi.fn(async () => ({ status: "qr", qr: "data:image/png;base64,AAAA", pairingCode: null, phone: null, risk: null })),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

const overview = (connection: unknown) => ({ configured: true, gatewayConfigured: true, appId: "1074962072209272", configId: "cfg", graphVersion: "v26.0", connection });
async function render(connection: unknown) {
  vi.mocked(getWhatsappOverview).mockResolvedValue(overview(connection) as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root!.render(<QueryClientProvider client={client}><WhatsappConnectionCard /></QueryClientProvider>); });
  for (let i = 0; i < 20 && !container.querySelector("[data-whatsapp-card]"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  return container;
}
const menuItem = (text: string) => Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find((b) => b.textContent?.includes(text));
async function openMenu(c: HTMLElement) {
  const trigger = c.querySelector<HTMLButtonElement>("[data-whatsapp-menu]")!;
  await act(async () => {
    trigger.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
    await new Promise((r) => setTimeout(r, 20));
  });
}
const button = (c: HTMLElement, text: string) => Array.from(c.querySelectorAll("button")).find((b) => b.textContent?.includes(text));

describe("cardul WhatsApp cu conectarea oficială ascunsă", () => {
  it("comutatorul e oprit", () => {
    expect(WHATSAPP_OFFICIAL_ENABLED).toBe(false);
  });

  it("agent nou: doar conectarea rapidă, fără casetă de bifat, cu „Generează codul QR” activ direct", async () => {
    const c = await render(null);
    expect(c.querySelector("[data-whatsapp-gateway]")).not.toBeNull();
    expect(c.querySelector("[data-whatsapp-official]")).toBeNull();
    expect(c.textContent).not.toContain("Meta");
    expect(c.textContent).not.toContain("Înțeleg că această conectare");
    expect(c.querySelector('[role="checkbox"], input[type="checkbox"]')).toBeNull();
    const generate = button(c, "Generează codul QR");
    expect(generate).toBeDefined();
    expect(generate!.disabled).toBe(false);
    await act(async () => { generate!.click(); });
    // Fără conexiune oficială nu apare dialogul de înlocuire: sesiunea pornește direct.
    expect(document.body.textContent).not.toContain("Conexiunea oficială va fi înlocuită");
    expect(connectWhatsappGateway).toHaveBeenCalledWith({ data: {} });
  });

  it("codul de asociere rămâne disponibil", async () => {
    const c = await render(null);
    await act(async () => { button(c, "Conectează cu un cod în loc de QR")!.click(); });
    expect(c.querySelector('input[type="tel"]')).not.toBeNull();
    expect(button(c, "Generează codul")!.disabled).toBe(true); // până se scrie numărul
  });

  it("agentul cu o conexiune oficială activă o vede în continuare, cu deconectarea", async () => {
    const c = await render({ provider: "cloud_api", status: "connected", displayPhoneNumber: "+40 311 000 000", displayName: "Agenția Test", connectedAt: null, lastError: null });
    expect(c.querySelector("[data-whatsapp-number]")?.textContent).toBe("+40 311 000 000");
    expect(c.querySelector("[data-whatsapp-state]")?.textContent).toBe("Conectat");
    expect(c.querySelector("[data-whatsapp-gateway-badge]")).toBeNull();
    await openMenu(c);
    expect(menuItem("Deconectează")).toBeDefined();
    expect(menuItem("Reconectează cu cod QR nou")).toBeDefined();
    expect(document.querySelector('a[href="/app/settings/whatsapp-templates"]')?.textContent).toContain("Șabloane WhatsApp");
  });

  it("conexiune prin cod QR: numărul, starea și meniul cu „Deconectează” (cu confirmare) și „Reconectează cu cod QR nou”", async () => {
    const c = await render({ provider: "web_gateway", status: "connected", displayPhoneNumber: "+40722111222", displayName: "Agent", connectedAt: null, lastError: null });
    expect(c.querySelector("[data-whatsapp-connection-row]")?.textContent).toContain("+40722111222");
    expect(c.querySelector("[data-whatsapp-state]")?.textContent).toBe("Conectat");
    // Fluxul QR nu mai e afișat cât există conexiunea.
    expect(c.querySelector("[data-whatsapp-gateway]")).toBeNull();
    await openMenu(c);
    expect(document.querySelector('a[href="/app/settings/whatsapp-templates"]')).toBeNull();
    await act(async () => { menuItem("Deconectează")!.click(); });
    expect(document.body.textContent).toContain("Deconectezi WhatsApp?");
    expect(disconnectWhatsappGateway).not.toHaveBeenCalled();
    await act(async () => { Array.from(document.querySelectorAll("button")).filter((b) => b.textContent?.trim() === "Deconectează").at(-1)!.click(); });
    expect(disconnectWhatsappGateway).toHaveBeenCalledTimes(1);
  });

  it("„Reconectează cu cod QR nou” cere confirmare, apoi închide conexiunea veche", async () => {
    const c = await render({ provider: "web_gateway", status: "reconnecting", displayPhoneNumber: "+40722111222", displayName: "Agent", connectedAt: null, lastError: null });
    expect(c.querySelector("[data-whatsapp-reconnecting]")?.textContent).toBe("Se reconectează…");
    await openMenu(c);
    await act(async () => { menuItem("Reconectează cu cod QR nou")!.click(); });
    expect(document.body.textContent).toContain("Reconectezi cu un cod QR nou?");
    expect(disconnectWhatsappGateway).not.toHaveBeenCalled();
    await act(async () => { Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.trim() === "Reconectează")!.click(); });
    expect(disconnectWhatsappGateway).toHaveBeenCalledTimes(1);
  });

  it("conexiunea prin cod QR păstrează insigna și avertismentul", async () => {
    const c = await render({ provider: "web_gateway", status: "connected", displayPhoneNumber: "+40722111222", displayName: "Agent", connectedAt: null, lastError: "Risc ridicat de blocare — redu numărul de mesaje" });
    expect(c.querySelector("[data-whatsapp-gateway-badge]")?.textContent).toContain("Conectat prin cod QR");
    expect(c.querySelector("[data-whatsapp-warning]")?.textContent).toContain("Risc ridicat de blocare");
  });
});

describe("pornirea unei conexiuni Meta noi", () => {
  const cfg = { appId: "1074962072209272", appSecret: "s", configId: "c", verifyToken: "v" };
  const input = { userId: "u1", organizationId: "o1", code: "CODE", wabaId: "11111", phoneNumberId: "22222" };

  it("e refuzată pe server înainte de orice apel sau scriere, cu mesaj în română", async () => {
    const f = vi.fn<typeof fetch>();
    const db = { from: vi.fn() };
    const err = await startOfficialConnection(db, input, cfg, { fetch: f }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(WhatsappError);
    expect(err).toMatchObject({ code: "official_disabled" });
    expect(WHATSAPP_ERROR_MESSAGES.official_disabled).toBe("Conectarea oficială (Meta) nu este disponibilă momentan. Folosește conectarea rapidă cu cod QR.");
    expect(f).not.toHaveBeenCalled();
    expect(db.from).not.toHaveBeenCalled();
  });

  it("cu comutatorul pornit, fluxul existent rulează neschimbat", async () => {
    const f = vi.fn<typeof fetch>(async () => new Response("{}", { status: 400 }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(startOfficialConnection({ from: vi.fn() }, input, cfg, { enabled: true, fetch: f })).rejects.toMatchObject({ code: "exchange_failed" });
    expect(f).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
