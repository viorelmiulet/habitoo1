// @vitest-environment jsdom
// MB11 — imaginile atașate din aplicația de telefon apar sub mesajul lor în firul de pe site; fără imagini, firul rămâne la fel.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const detail = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/support.functions", () => ({
  getSupportTicket: async () => detail.value,
  replySupportTicketAsStaff: async () => ({ ok: true }),
  replyToSupportTicket: async () => ({ ok: true }),
  setSupportTicketStatus: async () => ({ ok: true }),
  SUPPORT_CATEGORY_LABELS: { technical: "Problemă tehnică" },
  SUPPORT_STATUS_LABELS: { open: "Deschis", in_progress: "În lucru", resolved: "Rezolvat", closed: "Închis" },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { document.body.innerHTML = ""; });

const ticket = (images?: string[]) => ({
  id: "t1", subject: "Tichet fictiv", category: "technical", status: "open", createdAt: "2026-12-28T10:00:00Z", lastMessageAt: "2026-12-28T10:00:00Z", lastReplyByStaff: false,
  createdByName: "Ana Exemplu", organizationId: "o1", organizationName: "Agenția Fictivă", messageCount: 1, contextPath: null, canReply: true,
  messages: [{ id: "m1", body: "Vezi captura.", createdAt: "2026-12-28T10:00:00Z", isStaff: false, isInternalNote: false, senderName: "Ana Exemplu", mine: true, ...(images ? { images } : {}) }],
});

async function render(value: unknown) {
  detail.value = value;
  const { SupportThread } = await import("./SupportThread");
  const host = document.body.appendChild(document.createElement("div"));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { createRoot(host).render(<QueryClientProvider client={client}><SupportThread ticketId="t1" staff /></QueryClientProvider>); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  return host;
}

it("mesajul cu imagini le arată sub el, fiecare deschizându-se în filă nouă", async () => {
  const host = await render(ticket(["https://dosar.exemplu.test/1.jpg", "https://dosar.exemplu.test/2.jpg"]));
  const links = [...host.querySelectorAll('ul[aria-label="Imagini atașate"] a')];
  expect(links.map((a) => a.getAttribute("href"))).toEqual(["https://dosar.exemplu.test/1.jpg", "https://dosar.exemplu.test/2.jpg"]);
  expect(links.every((a) => a.getAttribute("target") === "_blank")).toBe(true);
  expect(host.querySelectorAll("img")).toHaveLength(2);
});

it("mesajul fără imagini arată exact ca înainte: nicio listă de imagini", async () => {
  const host = await render(ticket());
  expect(host.textContent).toContain("Vezi captura.");
  expect(host.querySelector('ul[aria-label="Imagini atașate"]')).toBeNull();
  expect(host.querySelectorAll("img")).toHaveLength(0);
});
