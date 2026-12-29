// SA2 — răspunsul suportului trimis de pe telefon ajunge la utilizator o singură dată: același `id` trimis a doua oară
// nu adaugă al doilea mesaj și nu mai scrie a doua notificare. Baza de date este simulată; nimic real nu este atins.
import { beforeEach, describe, expect, it, vi } from "vitest";

const TICKET = "88888888-8888-4888-8888-888888888888";
const MESSAGE = "99999999-9999-4999-8999-999999999999";
const STAFF = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const store = vi.hoisted(() => ({
  ticket: null as Record<string, unknown> | null,
  messages: [] as Record<string, unknown>[],
  notifications: [] as Record<string, unknown>[],
  audits: [] as Record<string, unknown>[],
}));

vi.mock("@/integrations/supabase/client.server", () => {
  const from = (table: string) => {
    const filters: Record<string, unknown> = {};
    let insert: Record<string, unknown> | null = null;
    let update: Record<string, unknown> | null = null;
    const run = () => {
      if (insert) {
        if (table === "support_ticket_messages") {
          if (store.messages.some((m) => m["id"] === insert?.["id"])) return { data: null, error: { code: "23505", message: "duplicate key" } };
          const row = { id: insert["id"] ?? `m-${store.messages.length}`, ...insert };
          store.messages.push(row);
          return { data: { id: row.id }, error: null };
        }
        if (table === "notifications") store.notifications.push(insert);
        if (table === "audit_logs") store.audits.push(insert);
        return { data: null, error: null };
      }
      if (update) {
        if (table === "support_tickets" && store.ticket) store.ticket = { ...store.ticket, ...update };
        return { data: null, error: null };
      }
      if (table === "support_tickets") return { data: store.ticket, error: null };
      if (table === "support_ticket_messages") return { data: store.messages.find((m) => m["id"] === filters["id"]) ?? null, error: null };
      return { data: null, error: null };
    };
    const q: Record<string, unknown> = {
      select: () => q,
      eq: (column: string, value: unknown) => ((filters[column] = value), q),
      insert: (value: Record<string, unknown>) => ((insert = value), q),
      update: (value: Record<string, unknown>) => ((update = value), q),
      maybeSingle: async () => run(),
      then: (done: (value: unknown) => unknown, failed?: (reason: unknown) => unknown) => Promise.resolve(run()).then(done, failed),
    };
    return q;
  };
  return { supabaseAdmin: { from } };
});

import { setTicketStatusCore, staffReplyCore } from "@/lib/support.server";

const context = (superadmin: boolean) => ({ supabase: { rpc: async () => ({ data: superadmin, error: null }) }, userId: STAFF });

beforeEach(() => {
  store.ticket = { id: TICKET, subject: "Nu pot publica", category: "technical", status: "open", created_at: "2026-12-28T09:00:00.000Z", last_message_at: "2026-12-28T09:00:00.000Z", last_reply_by_staff: false, created_by: USER, organization_id: "org", context_path: null };
  store.messages = [];
  store.notifications = [];
  store.audits = [];
});

describe("răspunsul suportului", () => {
  it("ajunge la utilizator ca de pe site: mesaj de suport, o notificare, tichetul trece „În lucru”", async () => {
    expect(await staffReplyCore(context(true), { ticketId: TICKET, body: "Verificăm acum.", isInternalNote: false }, { id: MESSAGE })).toEqual({ ok: true, repeated: false });
    expect(store.messages).toEqual([expect.objectContaining({ id: MESSAGE, ticket_id: TICKET, sender_id: STAFF, is_staff: true, is_internal_note: false, body: "Verificăm acum." })]);
    expect(store.notifications).toEqual([expect.objectContaining({ user_id: USER, type: "support_ticket", title: "Răspuns la tichetul tău de suport", link: `/app/support?ticket=${TICKET}` })]);
    expect(store.ticket).toMatchObject({ status: "in_progress", last_reply_by_staff: true });
  });

  it("aceeași cheie trimisă a doua oară: un singur mesaj și o singură notificare", async () => {
    await staffReplyCore(context(true), { ticketId: TICKET, body: "Verificăm acum.", isInternalNote: false }, { id: MESSAGE });
    expect(await staffReplyCore(context(true), { ticketId: TICKET, body: "Verificăm acum.", isInternalNote: false }, { id: MESSAGE })).toEqual({ ok: true, repeated: true });
    expect(store.messages).toHaveLength(1);
    expect(store.notifications).toHaveLength(1);
  });

  it("fără cheie (site-ul): fiecare trimitere este un mesaj, ca până acum", async () => {
    await staffReplyCore(context(true), { ticketId: TICKET, body: "Primul.", isInternalNote: false });
    await staffReplyCore(context(true), { ticketId: TICKET, body: "Al doilea.", isInternalNote: false });
    expect(store.messages).toHaveLength(2);
    expect(store.notifications).toHaveLength(2);
  });

  it("un cont care nu este superadmin este refuzat înainte de orice scriere", async () => {
    await expect(staffReplyCore(context(false), { ticketId: TICKET, body: "x", isInternalNote: false }, { id: MESSAGE })).rejects.toThrow("Acces refuzat");
    await expect(setTicketStatusCore(context(false), { ticketId: TICKET, status: "resolved" })).rejects.toThrow("Acces refuzat");
    expect([store.messages, store.notifications, store.audits]).toEqual([[], [], []]);
  });
});

describe("schimbarea stării", () => {
  it("scrie notificarea și jurnalul o dată; aceeași stare nu mai scrie nimic", async () => {
    expect(await setTicketStatusCore(context(true), { ticketId: TICKET, status: "resolved" })).toEqual({ ok: true, changed: true });
    expect(store.ticket).toMatchObject({ status: "resolved", resolved_by: STAFF });
    expect(store.audits).toEqual([expect.objectContaining({ action: "support_ticket.status_changed", old_values: { status: "open" }, actor_id: STAFF })]);
    expect(await setTicketStatusCore(context(true), { ticketId: TICKET, status: "resolved" })).toEqual({ ok: true, changed: false });
    expect([store.notifications.length, store.audits.length]).toEqual([1, 1]);
  });
});
