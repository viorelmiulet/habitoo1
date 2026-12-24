import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Funcțiile de suport, cu trimiterea simulată și baza de date doar în memorie; toate datele sunt fictive.
 * Rulează cu `vitest.support-email.config.ts`, fără transformarea de transport a funcțiilor de server.
 */
const sendTemplateEmail = vi.fn(async (..._args: unknown[]) => ({ sent: true }));
vi.mock("@/lib/email-templates/send-email", () => ({ sendTemplateEmail: (...args: unknown[]) => sendTemplateEmail(...args) }));

type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
function query(table: string) {
  const filters: [string, string, unknown][] = [];
  let inserted: Row[] | null = null;
  const pending: (() => void)[] = [];
  const flush = () => { while (pending.length) pending.shift()!(); };
  const rows = () => (db[table] ?? []).filter((r) => filters.every(([op, col, value]) => (op === "eq" ? r[col] === value : (value as unknown[]).includes(r[col]))));
  const q = {
    select: () => q, order: () => q, limit: () => q,
    eq: (c: string, v: unknown) => { filters.push(["eq", c, v]); return q; },
    in: (c: string, v: unknown) => { filters.push(["in", c, v]); return q; },
    insert: (raw: Row | Row[]) => {
      inserted = (Array.isArray(raw) ? raw : [raw]).map((r) => ({ id: `${table}-${(db[table] ?? []).length + 1}`, created_at: "2026-12-24T20:14:00Z", ...r }));
      (db[table] ??= []).push(...inserted);
      return q;
    },
    update: (patch: Row) => { pending.push(() => { for (const r of rows()) Object.assign(r, patch); }); return q; },
    maybeSingle: async () => { flush(); return { data: inserted?.[0] ?? rows()[0] ?? null, error: null }; },
    then: (resolve: (value: unknown) => unknown) => { flush(); return Promise.resolve({ data: inserted ?? rows(), error: null }).then(resolve); },
  };
  return q;
}
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => query(table), auth: { admin: { getUserById: async () => ({ data: { user: null } }) } } },
}));
vi.mock("@tanstack/react-start", () => {
  const build = () => {
    const self: Record<string, unknown> = {};
    self["middleware"] = () => self;
    self["inputValidator"] = () => self;
    self["handler"] = (fn: unknown) => fn;
    return self;
  };
  return { createServerFn: () => build() };
});
vi.mock("@/lib/org-access", () => ({ requireActiveOrgAuth: {} }));

const ORG = "11111111-1111-4111-8111-111111111111";
const USER = "33333333-3333-4333-8333-333333333333";
const STAFF = "66666666-6666-4666-8666-666666666666";

type Handler = (input: { data: Row; context: unknown }) => Promise<{ ok: true; ticketId?: string }>;
const context = (userId: string, superadmin = false) => ({
  userId,
  supabase: { rpc: (fn: string) => Promise.resolve({ data: fn === "is_superadmin" ? superadmin : false, error: null }) },
});
const support = async () => (await import("./support.functions")) as unknown as Record<string, Handler>;
const emailAudits = () => (db["audit_logs"] ?? []).filter((a) => String(a["action"]).endsWith("_email"));
const sentOptions = (call: number) => sendTemplateEmail.mock.calls[call]![2] as { templateData: { subject: string; note: string }; idempotencyKey: string; replyTo?: string };
const open = async () => (await support())["createSupportTicket"]!({
  data: { subject: "Nu pot publica un anunț", body: "Textul întreg al tichetului de test.", category: "technical", contextPath: "/app/properties" },
  context: context(USER),
});

describe("trimiterea din funcțiile de suport", () => {
  beforeEach(() => {
    for (const key of Object.keys(db)) delete db[key];
    db["organizations"] = [{ id: ORG, name: "Agenția Exemplu" }];
    db["profiles"] = [
      { id: USER, organization_id: ORG, full_name: "Persoană Exemplu", email: "utilizator@example.test" },
      { id: STAFF, organization_id: null, full_name: "Suport Exemplu", email: "suport@example.test" },
    ];
    db["user_roles"] = [{ user_id: STAFF, role: "superadmin" }];
    sendTemplateEmail.mockReset().mockResolvedValue({ sent: true });
    vi.stubEnv("CONTACT_INBOX", "inbox@example.test");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("tichet nou: un email în căsuța platformei, cu dovada în `audit_logs`; clopoțelul rămâne", async () => {
    const out = await open();
    expect(out).toMatchObject({ ok: true, ticketId: "support_tickets-1" });
    expect(sendTemplateEmail).toHaveBeenCalledTimes(1);
    expect(sendTemplateEmail.mock.calls[0]!.slice(0, 2)).toEqual(["platform-request", "inbox@example.test"]);
    expect(sentOptions(0)).toMatchObject({
      templateData: { subject: "Tichet nou: Nu pot publica un anunț – Agenția Exemplu", note: "Textul întreg al tichetului de test." },
      idempotencyKey: "support-ticket-support_tickets-1",
      replyTo: "utilizator@example.test",
    });
    expect(emailAudits()).toEqual([expect.objectContaining({ action: "support_ticket.request_email", entity: "support_tickets", entity_id: "support_tickets-1", organization_id: ORG, actor_id: USER, new_values: expect.objectContaining({ status: "sent", to: "inbox@example.test" }) })]);
    expect(JSON.stringify(emailAudits())).not.toContain("Textul întreg");
    expect(db["notifications"]).toEqual([expect.objectContaining({ user_id: STAFF, type: "support_ticket", title: "Tichet nou: Nu pot publica un anunț", link: "/superadmin/support" })]);
  });

  it("răspunsul utilizatorului: un email cu id-ul mesajului drept cheie", async () => {
    await open();
    const out = await (await support())["replyToSupportTicket"]!({ data: { ticketId: "support_tickets-1", body: "Am încercat din nou." }, context: context(USER) });
    expect(out).toEqual({ ok: true });
    expect(sendTemplateEmail).toHaveBeenCalledTimes(2);
    expect(sentOptions(1)).toMatchObject({
      templateData: { subject: "Răspuns la tichet: Nu pot publica un anunț – Agenția Exemplu", note: "Am încercat din nou." },
      idempotencyKey: "support-ticket-reply-support_ticket_messages-2",
      replyTo: "utilizator@example.test",
    });
    expect(emailAudits().map((a) => a["action"])).toEqual(["support_ticket.request_email", "support_ticket.reply_email"]);
  });

  it("niciun email la răspunsul de suport, la nota internă sau la schimbarea stării", async () => {
    await open();
    const fns = await support();
    const staff = context(STAFF, true);
    await fns["replyToSupportTicket"]!({ data: { ticketId: "support_tickets-1", body: "Răspuns al echipei, din firul utilizatorului." }, context: staff });
    await fns["replySupportTicketAsStaff"]!({ data: { ticketId: "support_tickets-1", body: "Răspuns de suport.", isInternalNote: false }, context: staff });
    await fns["replySupportTicketAsStaff"]!({ data: { ticketId: "support_tickets-1", body: "Notă internă.", isInternalNote: true }, context: staff });
    await fns["setSupportTicketStatus"]!({ data: { ticketId: "support_tickets-1", status: "resolved" }, context: staff });
    expect(db["support_ticket_messages"]).toHaveLength(4);
    expect(sendTemplateEmail).toHaveBeenCalledTimes(1);
    expect(emailAudits()).toHaveLength(1);
    // Chiar apelată direct, trimiterea refuză un mesaj de suport sau o notă internă.
    const { notifySupportTicketReply } = await import("./support-ticket-email.server");
    for (const id of ["support_ticket_messages-2", "support_ticket_messages-3", "support_ticket_messages-4"]) expect(await notifySupportTicketReply(id)).toBeNull();
    expect(sendTemplateEmail).toHaveBeenCalledTimes(1);
  });

  it("o trimitere eșuată nu aruncă și nu împiedică salvarea", async () => {
    sendTemplateEmail.mockRejectedValue(new Error("serviciu indisponibil"));
    const out = await open();
    expect(out).toMatchObject({ ok: true, ticketId: "support_tickets-1" });
    const reply = await (await support())["replyToSupportTicket"]!({ data: { ticketId: "support_tickets-1", body: "Am încercat din nou." }, context: context(USER) });
    expect(reply).toEqual({ ok: true });
    expect(db["support_tickets"]).toHaveLength(1);
    expect(db["support_ticket_messages"]!.map((m) => m["body"])).toEqual(["Textul întreg al tichetului de test.", "Am încercat din nou."]);
    expect(emailAudits().map((a) => (a["new_values"] as Row)["status"])).toEqual(["failed", "failed"]);
  });
});
