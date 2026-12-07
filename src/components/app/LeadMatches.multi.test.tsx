// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ connected: true, state: vi.fn(), load: vi.fn(), send: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: unknown }) => children }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/whatsapp/whatsapp.functions", () => ({ getWhatsappContactState: m.state }));
vi.mock("@/lib/whatsapp/messaging.functions", () => ({ getWhatsappConversation: m.load, sendWhatsappTextMessage: m.send }));
vi.mock("@/lib/whatsapp/inbox.functions", () => ({ markWhatsappConversationRead: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/hooks/use-whatsapp-doorbell", () => ({ useWhatsappDoorbell: () => undefined, WHATSAPP_QUERY_ROOT: "whatsapp" }));
vi.mock("@/components/app/whatsapp/WhatsappTemplatePicker", () => ({ WhatsappTemplatePicker: () => null }));

import { closeWhatsappPanel } from "@/lib/whatsapp/contact";
import { WhatsappPanelHost } from "@/components/app/whatsapp/WhatsappPanelHost";
import { LeadMatchesPanel } from "./LeadMatches";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | null = null;
const wait = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

const LEAD_ID = "11111111-1111-4111-8111-111111111111";
const base = { publish_status: "published", status: "active", deleted_at: null, archived_at: null, property_type: "apartment", rooms: 2, surface: 57, land_surface: null, city: "București", district: "Militari", price: 180000, currency: "EUR", transaction_kind: "sale", reference: "HB-1", title: "Apartament" };
const prop = (n: number, extra: Record<string, unknown> = {}) => ({ ...base, id: `0000000${n}-0000-4000-8000-000000000000`, public_slug: `oferta-${n}`, reference: `HB-${n}`, ...extra });
const matches = [
  prop(1),
  prop(2, { property_type: "apartment", rooms: 1, district: "Chiajna", price: null }),
  prop(3, { publish_status: "draft" }),
  prop(4, { property_type: "house", rooms: 4, district: "Pipera" }),
].map((property) => ({ property, match: { score: 80, reasons: [], misses: [] } }));
const lead = { id: LEAD_ID, name: "Ana Pop", phone: "0722 111 222", email: null };
const link = (n: number) => `https://www.habitoo.ro/oferta/oferta-${n}`;

async function render(count = matches.length) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const data = { source: matches[0]!.property, matches: matches.slice(0, count) };
  await act(async () => {
    root?.render(
      <QueryClientProvider client={client}>
        <LeadMatchesPanel lead={lead as never} data={data as never} isLoading={false} organization={null} />
        <WhatsappPanelHost />
      </QueryClientProvider>,
    );
  });
  await wait();
  return host;
}
const field = () => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Mesaj WhatsApp"]');

beforeEach(() => {
  m.connected = true;
  m.state.mockReset().mockImplementation(async () => ({ connected: m.connected }));
  m.load.mockReset().mockResolvedValue({ userId: "u1", provider: "web_gateway", connected: true, phone: "+40722111222", lastInboundAt: null, messages: [] });
  m.send.mockReset().mockResolvedValue({ ok: true, id: "x" });
});
afterEach(() => { act(() => { closeWhatsappPanel(); root?.unmount(); }); root = null; document.body.innerHTML = ""; });

describe("Trimite toate în fișa lead-ului", () => {
  it("o singură potrivire: fără buton și fără casete", async () => {
    const host = await render(1);
    expect(host.querySelector("[data-multi-offer]")).toBeNull();
    expect(host.querySelector('[role="checkbox"]')).toBeNull();
  });

  it("Trimite toate: un mesaj cu ofertele publice, pus în câmp și netrimis", async () => {
    const host = await render();
    const btn = host.querySelector<HTMLButtonElement>("[data-multi-offer] button[data-whatsapp-in-app]");
    expect(btn?.textContent).toContain("Trimite toate");
    expect(host.querySelector("[data-multi-offer]")?.textContent).toContain("Ofertele nepublice (1) nu sunt incluse.");
    await act(async () => { btn?.click(); });
    await wait();
    expect(m.load).toHaveBeenCalledWith({ data: { target: { leadId: LEAD_ID } } });
    expect(field()?.value).toBe(
      [
        "Bună ziua, avem câteva oferte care se potrivesc cu ce căutați:",
        `• Apartament cu 2 camere în Militari – 180.000 € – ${link(1)}`,
        `• Garsonieră în Chiajna – ${link(2)}`,
        `• Casă în Pipera – 180.000 € – ${link(4)}`,
        "Vă interesează vreuna?",
      ].join("\n") + "\n\nAgenție imobiliară",
    );
    expect(field()?.value).not.toMatch(/\b(?:o|1)\s+camer/i);
    expect(field()?.value).not.toContain("0000-4000");
    expect(m.send).not.toHaveBeenCalled();
  });

  it("selecție: doar ofertele bifate, în ordinea bifării; cea nepublică nu se poate bifa", async () => {
    const host = await render();
    const boxes = [...host.querySelectorAll<HTMLButtonElement>('[role="checkbox"]')];
    expect(boxes).toHaveLength(4);
    expect(boxes[2]?.disabled).toBe(true);
    await act(async () => { boxes[3]?.click(); });
    await act(async () => { boxes[0]?.click(); });
    const btn = host.querySelector<HTMLButtonElement>("[data-multi-offer] button[data-whatsapp-in-app]");
    expect(btn?.textContent).toContain("Trimite selectate (2)");
    await act(async () => { btn?.click(); });
    await wait();
    expect(field()?.value.split("\n").filter((l) => l.startsWith("• "))).toEqual([
      `• Casă în Pipera – 180.000 € – ${link(4)}`,
      `• Apartament cu 2 camere în Militari – 180.000 € – ${link(1)}`,
    ]);
    expect(m.send).not.toHaveBeenCalled();
  });

  it("fără WhatsApp conectat: linkul wa.me cu același mesaj", async () => {
    m.connected = false;
    const host = await render();
    const a = host.querySelector<HTMLAnchorElement>("[data-multi-offer] a");
    const href = a?.getAttribute("href") ?? "";
    expect(href.startsWith("https://wa.me/0722111222?text=")).toBe(true);
    expect(decodeURIComponent(href.split("text=")[1] ?? "")).toContain(`• Garsonieră în Chiajna – ${link(2)}`);
    expect(host.querySelector("[data-multi-offer] button[data-whatsapp-in-app]")).toBeNull();
  });
});
