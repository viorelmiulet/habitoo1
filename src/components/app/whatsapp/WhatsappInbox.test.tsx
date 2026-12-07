// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ inbox: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, search, params, hash: _hash, ...rest }: { children: unknown; to: string; search?: unknown; params?: Record<string, string>; hash?: string }) => (
    <a href={to.replace("$id", params?.["id"] ?? "")} data-search={search ? JSON.stringify(search) : undefined} {...rest}>{children as never}</a>
  ),
}));
vi.mock("@/hooks/use-whatsapp-doorbell", () => ({ WHATSAPP_QUERY_ROOT: "whatsapp", useWhatsappDoorbell: vi.fn() }));
vi.mock("@/lib/whatsapp/inbox.functions", () => ({ getWhatsappInbox: m.inbox }));
vi.mock("./WhatsappConversation", () => ({ WhatsappConversation: ({ target }: { target: { phone: string } }) => <div data-conversation={target.phone} /> }));

import { WhatsappInbox } from "./WhatsappInbox";
import { mapInboxRow } from "@/lib/whatsapp/inbox";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

const row = (over: Record<string, unknown>) => mapInboxRow({
  phone: "+40758433114", last_at: new Date().toISOString(), unread: 0, wa_name: null, contact_id: null, contact_name: null, lead_id: null, lead_name: null,
  last_direction: "inbound", last_body: "Bună", last_type: "text", last_status: "received", last_template: null, ...over,
});
const UNKNOWN = row({ unread: 2, wa_name: "Viorel", last_body: "Mai e liber?" });
const KNOWN = row({ phone: "+40722111222", contact_id: "c1", contact_name: "Ana Pop", lead_id: "l1", lead_name: "Ana", last_direction: "outbound", last_status: "delivered", last_body: "Da" });

async function render(view: unknown, selected: string | null = null) {
  m.inbox.mockResolvedValue(view);
  const onSelect = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const c = document.createElement("div");
  document.body.append(c);
  root = createRoot(c);
  await act(async () => { root!.render(<QueryClientProvider client={client}><WhatsappInbox selected={selected} onSelect={onSelect} /></QueryClientProvider>); });
  for (let i = 0; i < 20 && !c.querySelector("[data-whatsapp-inbox], [data-whatsapp-inbox-not-connected]"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  return { c, onSelect };
}
const view = (over: Record<string, unknown> = {}) => ({ userId: "u1", connected: true, provider: "web_gateway", conversations: [UNKNOWN, KNOWN], ...over });

describe("WhatsappInbox", () => {
  it("lista arată numele, ultimul mesaj, starea ultimului mesaj trimis și punctul de necitit; click alege conversația", async () => {
    const { c, onSelect } = await render(view());
    const items = Array.from(c.querySelectorAll<HTMLElement>("[data-whatsapp-inbox-item]"));
    expect(items.map((i) => i.getAttribute("data-whatsapp-inbox-item"))).toEqual(["+40758433114", "+40722111222"]);
    expect(items[0]!.textContent).toContain("Viorel");
    expect(items[0]!.textContent).toContain("Mai e liber?");
    expect(items[0]!.querySelector("[data-whatsapp-inbox-unread]")?.getAttribute("aria-label")).toBe("2 mesaje necitite");
    expect(items[1]!.textContent).toContain("Ana Pop");
    expect(items[1]!.textContent).toContain("Tu: Da");
    expect(items[1]!.textContent).toContain("Livrat");
    expect(items[1]!.querySelector("[data-whatsapp-inbox-unread]")).toBeNull();
    expect(c.querySelector("[data-conversation]")).toBeNull();
    await act(async () => { items[0]!.click(); });
    expect(onSelect).toHaveBeenCalledWith("+40758433114");
  });

  it("conversație fără contact și fără lead: „Creează contact” și „Creează lead” cu numărul și numele precompletate", async () => {
    const { c } = await render(view(), "+40758433114");
    expect(c.querySelector("[data-conversation]")?.getAttribute("data-conversation")).toBe("+40758433114");
    const contact = c.querySelector('[data-whatsapp-inbox-create="contact"]')!;
    const lead = c.querySelector('[data-whatsapp-inbox-create="lead"]')!;
    expect(contact.textContent).toContain("Creează contact");
    expect(contact.getAttribute("href")).toBe("/app/contacts");
    expect(lead.textContent).toContain("Creează lead");
    expect(lead.getAttribute("href")).toBe("/app/leads");
    for (const a of [contact, lead]) expect(JSON.parse(a.getAttribute("data-search")!)).toEqual({ new: true, telefon: "+40758433114", nume: "Viorel" });
    expect(c.querySelector("[data-whatsapp-inbox-contact], [data-whatsapp-inbox-lead]")).toBeNull();
  });

  it("număr legat de un contact / lead: linkuri către fișe, fără butoanele de creare", async () => {
    const { c } = await render(view(), "+40722111222");
    expect(c.querySelector("[data-whatsapp-inbox-contact]")?.getAttribute("href")).toBe("/app/contacts/c1");
    expect(JSON.parse(c.querySelector("[data-whatsapp-inbox-lead]")!.getAttribute("data-search")!)).toEqual({ lead: "l1" });
    expect(c.querySelector("[data-whatsapp-inbox-create]")).toBeNull();
  });

  it("fără conexiune și fără istoric: căsuța nu arată nimic, conectarea e deasupra, în pagină", async () => {
    const { c } = await render(view({ connected: false, provider: null, conversations: [] }));
    expect(c.querySelector("[data-whatsapp-inbox]")).toBeNull();
    expect(c.querySelector('a[href="/app/settings"]')).toBeNull();
    expect(c.textContent).not.toContain("Setări → Integrări");
  });

  it("fără conexiune, cu istoric: conversațiile vechi rămân vizibile, fără trimitere în Setări", async () => {
    const { c } = await render(view({ connected: false, provider: null }));
    expect(c.querySelector("[data-whatsapp-inbox-not-connected]")?.textContent).toContain("WhatsApp nu este conectat");
    expect(c.querySelector("[data-whatsapp-inbox]")).not.toBeNull();
    expect(c.querySelector('a[href="/app/settings"]')).toBeNull();
  });
});
