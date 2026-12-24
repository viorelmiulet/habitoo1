import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendTemplateEmail = vi.fn();
type Row = Record<string, unknown>;
const tables: Record<string, Row | null> = {};
const audits: Row[] = [];
let authEmail: string | null = null;
vi.mock("./email-templates/send-email", () => ({ sendTemplateEmail: (...args: unknown[]) => sendTemplateEmail(...args) }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      q["select"] = () => q;
      q["eq"] = () => q;
      q["maybeSingle"] = async () => ({ data: tables[table] ?? null, error: null });
      q["insert"] = async (row: Row) => { audits.push(row); return { error: null }; };
      return q;
    },
    auth: { admin: { getUserById: async () => ({ data: { user: authEmail ? { email: authEmail } : null } }) } },
  },
}));

import { personLine, portalActivationRequestEmail, portalSelfActivationEmail, providerNotifyLine } from "./portal-activation-email";
import { notifyPortalActivationRequest, notifyPortalSelfActivation } from "./portal-activation-email.server";

/** Toate datele sunt fictive; trimiterea este simulată. */
const REQUEST = "44444444-4444-4444-8444-444444444444";
const ORG = "11111111-1111-4111-8111-111111111111";
const USER = "33333333-3333-4333-8333-333333333333";
const CONNECTION = "55555555-5555-4555-8555-555555555555";
const base = {
  id: REQUEST,
  portalName: "Portal Exemplu",
  agencyName: "Agenția Exemplu",
  requester: { name: "Persoană Exemplu", email: "solicitant@example.test" },
  note: "Avem deja cont la portal.",
  auto: false,
  providerNotify: null,
  requestedAt: "2026-12-24T20:14:00Z",
};
const values = (rows: { label: string; value: string }[]) => Object.fromEntries(rows.map((r) => [r.label, r.value]));

describe("conținutul emailurilor", () => {
  it("cerere în așteptare: subiect, rânduri, link, `replyTo`, cheie", () => {
    const email = portalActivationRequestEmail(base);
    expect(email.data.subject).toBe("Cerere de activare: Portal Exemplu – Agenția Exemplu");
    expect(email.data.rows.map((r) => r.label)).toEqual(["Agenție", "Portal", "Solicitant", "Notă", "Stare", "Trimisă la"]);
    expect(values(email.data.rows)).toEqual({
      "Agenție": "Agenția Exemplu",
      "Portal": "Portal Exemplu",
      "Solicitant": "Persoană Exemplu (solicitant@example.test)",
      "Notă": "Avem deja cont la portal.",
      "Stare": "În așteptare",
      "Trimisă la": "24.12.2026, 22:14",
    });
    expect(email.data.actionLabel).toBe("Vezi cererile");
    expect(email.data.actionUrl).toBe("https://crm.habitoo.ro/superadmin/portals");
    expect(email.replyTo).toBe("solicitant@example.test");
    expect(email.idempotencyKey).toBe(`portal-activation-request-${REQUEST}`);
  });

  it("fără notă nu există rândul „Notă”; fără email nu există `replyTo`", () => {
    const email = portalActivationRequestEmail({ ...base, note: "  ", requester: { name: "Persoană Exemplu", email: null } });
    expect(email.data.rows.map((r) => r.label)).toEqual(["Agenție", "Portal", "Solicitant", "Stare", "Trimisă la"]);
    expect(values(email.data.rows)["Solicitant"]).toBe("Persoană Exemplu");
    expect(email.replyTo).toBeNull();
  });

  it("aprobată automat: subiectul și rândul despre emailul către furnizor", () => {
    const sent = portalActivationRequestEmail({ ...base, auto: true, note: null, providerNotify: { status: "sent" } });
    expect(sent.data.subject).toBe("Activare automată: Portal Exemplu – Agenția Exemplu");
    expect(sent.data.rows.map((r) => r.label)).toEqual(["Agenție", "Portal", "Solicitant", "Stare", "Email către furnizor", "Trimisă la"]);
    expect(values(sent.data.rows)).toMatchObject({ "Stare": "Aprobată automat", "Email către furnizor": "Trimis" });
    expect(sent.idempotencyKey).toBe(`portal-activation-request-${REQUEST}`);
    expect(sent.replyTo).toBe("solicitant@example.test");
    const failed = portalActivationRequestEmail({ ...base, auto: true, providerNotify: { status: "failed", error: "refuzat" } });
    expect(values(failed.data.rows)["Email către furnizor"]).toBe("Eșuat: refuzat");
  });

  it("starea emailului către furnizor, pe fiecare rezultat", () => {
    expect(providerNotifyLine(null)).toBe("Eșuat");
    expect(providerNotifyLine({ status: "skipped", reason: "already_sent" })).toBe("Trimis anterior");
    expect(providerNotifyLine({ status: "incomplete", missing: ["CUI", "oraș"] })).toBe("Netrimis: lipsesc date ale firmei (CUI, oraș)");
    expect(providerNotifyLine({ status: "no_recipient", error: "x" })).toBe("Netrimis: destinatar nesetat");
    expect(personLine({ name: null, email: null })).toBe("—");
    expect(personLine({ name: " ", email: "a@example.test" })).toBe("a@example.test");
  });

  it("activare făcută de agenție: subiect, rânduri, link și cheie pe eveniment", () => {
    const email = portalSelfActivationEmail({ connectionId: CONNECTION, portalName: "Portal Exemplu", agencyName: "Agenția Exemplu", actor: base.requester, at: "2026-07-01T21:30:00Z" });
    expect(email.data.subject).toBe("Activare făcută de agenție: Portal Exemplu – Agenția Exemplu");
    expect(values(email.data.rows)).toEqual({
      "Agenție": "Agenția Exemplu",
      "Portal": "Portal Exemplu",
      "Activat de": "Persoană Exemplu (solicitant@example.test)",
      "La": "02.07.2026, 00:30",
    });
    expect(email.data.rows.map((r) => r.label)).toEqual(["Agenție", "Portal", "Activat de", "La"]);
    expect(email.data.actionUrl).toBe("https://crm.habitoo.ro/superadmin/portals");
    expect(email.idempotencyKey).toBe(`portal-self-activation-${CONNECTION}-2026-07-01T21:30:00Z`);
    const later = portalSelfActivationEmail({ connectionId: CONNECTION, portalName: "Portal Exemplu", agencyName: "Agenția Exemplu", actor: base.requester, at: "2026-08-01T10:00:00Z" });
    expect(later.idempotencyKey).not.toBe(email.idempotencyKey);
  });
});

describe("trimiterea de pe server", () => {
  beforeEach(() => {
    sendTemplateEmail.mockReset();
    audits.length = 0;
    authEmail = null;
    for (const key of Object.keys(tables)) delete tables[key];
    tables["organizations"] = { name: "Agenția Exemplu" };
    tables["profiles"] = { full_name: "Persoană Exemplu", email: "solicitant@example.test" };
    tables["portal_activation_requests"] = { id: REQUEST, organization_id: ORG, status: "pending", note: null, requested_at: "2026-12-24T20:14:00Z", requested_by: USER };
    tables["portal_connections"] = { id: CONNECTION };
    vi.stubEnv("CONTACT_INBOX", "inbox@example.test");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("cererea: pleacă în căsuța platformei, cu dovada în `audit_logs`", async () => {
    sendTemplateEmail.mockResolvedValue({ sent: true });
    const result = await notifyPortalActivationRequest({ requestId: REQUEST, portalName: "Portal Exemplu", providerNotify: null });
    expect(result).toMatchObject({ status: "sent", to: "inbox@example.test", subject: "Cerere de activare: Portal Exemplu – Agenția Exemplu" });
    expect(sendTemplateEmail).toHaveBeenCalledExactlyOnceWith("platform-request", "inbox@example.test", expect.objectContaining({
      idempotencyKey: `portal-activation-request-${REQUEST}`,
      replyTo: "solicitant@example.test",
    }));
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ organization_id: ORG, actor_id: USER, entity: "portal_activation_requests", entity_id: REQUEST, action: "portal.activation_request_email", new_values: { status: "sent" } });
  });

  it("cererea aprobată la creare dă emailul de activare automată; emailul lipsă din profil vine din cont", async () => {
    sendTemplateEmail.mockResolvedValue({ sent: true });
    tables["portal_activation_requests"] = { ...tables["portal_activation_requests"], status: "approved" };
    tables["profiles"] = { full_name: "Persoană Exemplu", email: null };
    authEmail = "cont@example.test";
    const result = await notifyPortalActivationRequest({ requestId: REQUEST, portalName: "Portal Exemplu", providerNotify: { status: "failed", error: "refuzat" } });
    expect(result?.subject).toBe("Activare automată: Portal Exemplu – Agenția Exemplu");
    const options = sendTemplateEmail.mock.calls[0]![2] as { templateData: { rows: { label: string; value: string }[] }; replyTo?: string };
    expect(values(options.templateData.rows)["Email către furnizor"]).toBe("Eșuat: refuzat");
    expect(options.replyTo).toBe("cont@example.test");
  });

  it("fără cerere nu pleacă nimic", async () => {
    tables["portal_activation_requests"] = null;
    expect(await notifyPortalActivationRequest({ requestId: REQUEST, portalName: "Portal Exemplu", providerNotify: null })).toBeNull();
    expect(sendTemplateEmail).not.toHaveBeenCalled();
    expect(audits).toEqual([]);
  });

  it("o trimitere eșuată se înregistrează ca `failed` și nu aruncă", async () => {
    sendTemplateEmail.mockRejectedValue(new Error("serviciu indisponibil"));
    await expect(notifyPortalActivationRequest({ requestId: REQUEST, portalName: "Portal Exemplu", providerNotify: null })).resolves.toMatchObject({ status: "failed", sentAt: null });
    await expect(notifyPortalSelfActivation({ organizationId: ORG, portalId: "portal-exemplu", portalName: "Portal Exemplu", actorId: USER })).resolves.toMatchObject({ status: "failed" });
    expect(audits.map((a) => (a["new_values"] as Row)["status"])).toEqual(["failed", "failed"]);
  });

  it("activarea făcută de agenție: fără `replyTo`, cu dovada pe conexiune", async () => {
    sendTemplateEmail.mockResolvedValue({ sent: true });
    const result = await notifyPortalSelfActivation({ organizationId: ORG, portalId: "portal-exemplu", portalName: "Portal Exemplu", actorId: USER });
    expect(result).toMatchObject({ status: "sent", subject: "Activare făcută de agenție: Portal Exemplu – Agenția Exemplu" });
    const options = sendTemplateEmail.mock.calls[0]![2] as { idempotencyKey: string; replyTo?: string };
    expect(options.idempotencyKey.startsWith(`portal-self-activation-${CONNECTION}-`)).toBe(true);
    expect(options.replyTo).toBeUndefined();
    expect(audits[0]).toMatchObject({ organization_id: ORG, actor_id: USER, entity: "portal_connections", entity_id: CONNECTION, action: "portal.self_activation_email" });
  });
});
