// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PortalAgentContactsCard } from "./PortalAgentContactsCard";
import { getPortalAgentContacts, savePortalAgentContacts } from "@/lib/portals/agent-contact.functions";

vi.mock("@tanstack/react-start", async (original) => ({
  ...await original<typeof import("@tanstack/react-start")>(),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/portals/agent-contact.functions", () => ({ getPortalAgentContacts: vi.fn(), savePortalAgentContacts: vi.fn() }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

const view = (over: Record<string, unknown> = {}) => ({
  portalKey: "storia", portalName: "Storia", emailLocked: false,
  agents: [
    { userId: "ana", name: "Ana Pop", profileEmail: "ana@agentie.ro", profilePhone: "0722111222", email: null, phone: null },
    { userId: "bogdan", name: "Bogdan Ilie", profileEmail: "bogdan@agentie.ro", profilePhone: null, email: "b-storia@agentie.ro", phone: null },
  ],
  ...over,
});

async function render(data: unknown, portalId = "storia") {
  vi.mocked(getPortalAgentContacts).mockResolvedValue(data as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root!.render(<QueryClientProvider client={client}><PortalAgentContactsCard portalId={portalId} /></QueryClientProvider>); });
  for (let i = 0; i < 20 && !container.querySelector("[data-portal-contact-agent]"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  return container;
}
const setValue = (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => { setter.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
};
const field = (c: HTMLElement, label: string) => c.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
const saveButton = (c: HTMLElement) => Array.from(c.querySelectorAll("button")).find((b) => b.textContent === "Salvează")!;

describe("PortalAgentContactsCard", () => {
  it("un rând pe agent; câmpul gol arată ca placeholder valoarea din contul agentului", async () => {
    const c = await render(view());
    expect(c.querySelector("h3")?.textContent).toBe("Contact agenți pe portal");
    expect(c.querySelectorAll("[data-portal-contact-agent]")).toHaveLength(2);
    expect(field(c, "Ana Pop email pe portal").value).toBe("");
    expect(field(c, "Ana Pop email pe portal").placeholder).toBe("ana@agentie.ro");
    expect(field(c, "Ana Pop telefon pe portal").placeholder).toBe("0722111222");
    expect(field(c, "Bogdan Ilie email pe portal").value).toBe("b-storia@agentie.ro");
    expect(field(c, "Bogdan Ilie telefon pe portal").placeholder).toBe("fără telefon în cont");
    expect(saveButton(c).disabled).toBe(true);
  });

  it("emailul și telefonul se validează lângă câmp, iar „Salvează” trimite toate rândurile", async () => {
    vi.mocked(savePortalAgentContacts).mockResolvedValue({ saved: 2 } as never);
    const c = await render(view());
    setValue(field(c, "Ana Pop email pe portal"), "nu-e-email");
    setValue(field(c, "Ana Pop telefon pe portal"), "123");
    const row = c.querySelector('[data-portal-contact-agent="ana"]')!;
    expect(row.querySelector('[data-portal-contact-error="email"]')?.textContent).toBe("Email invalid.");
    expect(row.querySelector('[data-portal-contact-error="phone"]')?.textContent).toContain("Telefon mobil invalid");
    expect(saveButton(c).disabled).toBe(true);
    setValue(field(c, "Ana Pop email pe portal"), "Ana.Storia@agentie.ro");
    setValue(field(c, "Ana Pop telefon pe portal"), "+40 733 444 555");
    expect(row.querySelector("[data-portal-contact-error]")).toBeNull();
    await act(async () => { saveButton(c).click(); });
    expect(savePortalAgentContacts).toHaveBeenCalledTimes(1);
    expect(savePortalAgentContacts).toHaveBeenCalledWith({ data: { portalKey: "storia", agents: [
      { userId: "ana", email: "ana.storia@agentie.ro", phone: "0733444555" },
      { userId: "bogdan", email: "b-storia@agentie.ro", phone: null },
    ] } });
  });

  it("unde emailul este contul agentului, câmpul e blocat cu mesajul portalului, iar telefonul rămâne editabil", async () => {
    vi.mocked(savePortalAgentContacts).mockResolvedValue({ saved: 1 } as never);
    const c = await render(view({ portalKey: "homezz", portalName: "HomeZZ", emailLocked: true, agents: [view().agents[0]] }), "homezz");
    expect(field(c, "Ana Pop email pe portal").disabled).toBe(true);
    expect(c.querySelector("[data-portal-contact-email-locked]")?.textContent).toBe("Pe HomeZZ, emailul este contul agentului și nu poate fi schimbat aici");
    setValue(field(c, "Ana Pop telefon pe portal"), "0733444555");
    await act(async () => { saveButton(c).click(); });
    expect(savePortalAgentContacts).toHaveBeenCalledWith({ data: { portalKey: "homezz", agents: [{ userId: "ana", email: null, phone: "0733444555" }] } });
  });
});
