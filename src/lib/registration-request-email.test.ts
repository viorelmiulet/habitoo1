import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendTemplateEmail = vi.fn();
const auditInsert = vi.fn();
vi.mock("./email-templates/send-email", () => ({ sendTemplateEmail: (...args: unknown[]) => sendTemplateEmail(...args) }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (table: string) => ({ insert: (row: unknown) => auditInsert(table, row) }) } }));

import { registrationEmail, romaniaDateTime, type RegistrationEmailRequest } from "./registration-request-email";
import { notifyRegistrationRequest } from "./registration-request-email.server";

const request: RegistrationEmailRequest = {
  id: "11111111-1111-4111-8111-111111111111",
  updated_at: "2026-12-24T20:14:05.123456+00:00",
  agency_name: "Agenția Exemplu",
  legal_name: "EXEMPLU IMOBILIARE SRL",
  cui: "00000000",
  trade_registry_number: "J40/0000/2020",
  full_name: "Persoană Exemplu",
  phone: "0700 000 000",
  email: "solicitant@example.test",
  requested_plan: "pro",
  requested_term: "12m",
  anaf_status: "activa",
  anaf_inactive_since: null,
  anaf_verified_at: "2026-12-24T12:00:00+00:00",
};

describe("emailul cererii de înscriere", () => {
  it("subiectul, rândurile, linkul, `replyTo` și cheia", () => {
    const email = registrationEmail(request);
    expect(email.data.subject).toBe("Cerere de înscriere: Agenția Exemplu (CUI 00000000)");
    expect(email.data.rows.map((row) => row.label)).toEqual(["Agenție", "Denumire legală", "CUI", "Nr. Registrul Comerțului", "Persoană de contact", "Telefon", "Email", "Plan cerut și perioadă", "Stare la ANAF", "Trimisă la"]);
    const value = Object.fromEntries(email.data.rows.map((row) => [row.label, row.value]));
    expect(value).toMatchObject({
      "Agenție": "Agenția Exemplu",
      "Denumire legală": "EXEMPLU IMOBILIARE SRL",
      "CUI": "00000000",
      "Nr. Registrul Comerțului": "J40/0000/2020",
      "Persoană de contact": "Persoană Exemplu",
      "Telefon": "0700 000 000",
      "Email": "solicitant@example.test",
      "Plan cerut și perioadă": "Pro · anual",
      "Trimisă la": "24.12.2026, 22:14",
    });
    expect(value["Stare la ANAF"]).toMatch(/^Activă · verificată la /);
    expect(email.data.actionLabel).toBe("Vezi cererea");
    expect(email.data.actionUrl).toBe("https://crm.habitoo.ro/superadmin/agencies");
    expect(email.replyTo).toBe("solicitant@example.test");
    expect(email.idempotencyKey).toBe("registration-request-11111111-1111-4111-8111-111111111111-2026-12-24T20:14:05.123456+00:00");
  });

  it("aceeași trimitere are aceeași cheie; retrimiterea după respingere are alta", () => {
    expect(registrationEmail({ ...request }).idempotencyKey).toBe(registrationEmail(request).idempotencyKey);
    const resent = registrationEmail({ ...request, updated_at: "2026-12-27T09:00:00+00:00" });
    expect(resent.idempotencyKey).not.toBe(registrationEmail(request).idempotencyKey);
    expect(resent.idempotencyKey).toContain(request.id);
  });

  it("valorile care lipsesc: lunar, fără telefon, fără email, fără verificare", () => {
    const email = registrationEmail({ ...request, phone: null, email: null, requested_term: "30d", requested_plan: "basic", anaf_status: null, anaf_verified_at: null });
    const value = Object.fromEntries(email.data.rows.map((row) => [row.label, row.value]));
    expect(value).toMatchObject({ "Telefon": "—", "Email": "—", "Plan cerut și perioadă": "Basic · lunar", "Stare la ANAF": "Fără verificare salvată" });
    expect(email.replyTo).toBeNull();
  });

  it("ora României, vara și iarna", () => {
    expect(romaniaDateTime("2026-07-01T21:30:00Z")).toBe("02.07.2026, 00:30");
    expect(romaniaDateTime("2026-12-24T20:14:00Z")).toBe("24.12.2026, 22:14");
  });
});

/** Clientul utilizatorului: ține minte ce s-a cerut și întoarce rândul dat. */
function userDb(row: RegistrationEmailRequest | null, error: unknown = null) {
  const calls: { table: string; filters: [string, unknown][] } = { table: "", filters: [] };
  const query = {
    select: () => query,
    eq: (column: string, value: unknown) => { calls.filters.push([column, value]); return query; },
    maybeSingle: async () => ({ data: row, error }),
  };
  const db = { from: (table: string) => { calls.table = table; return query; } };
  return { db: db as never, calls };
}

describe("trimiterea de pe server", () => {
  beforeEach(() => {
    sendTemplateEmail.mockReset();
    auditInsert.mockReset().mockResolvedValue({ error: null });
    vi.stubEnv("CONTACT_INBOX", "inbox@example.test");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("citește doar cererea în așteptare a utilizatorului sesiunii și o trimite în căsuța platformei", async () => {
    sendTemplateEmail.mockResolvedValue({ sent: true });
    const { db, calls } = userDb(request);
    const result = await notifyRegistrationRequest(db, "user-1");
    expect(calls.table).toBe("agency_registration_requests");
    expect(calls.filters).toEqual([["user_id", "user-1"], ["status", "pending"]]);
    const email = registrationEmail(request);
    expect(sendTemplateEmail).toHaveBeenCalledExactlyOnceWith("platform-request", "inbox@example.test", { templateData: email.data, idempotencyKey: email.idempotencyKey, replyTo: "solicitant@example.test" });
    expect(result).toMatchObject({ status: "sent", to: "inbox@example.test", subject: email.data.subject });
    expect(auditInsert).toHaveBeenCalledExactlyOnceWith("audit_logs", {
      organization_id: null, actor_id: "user-1", entity: "agency_registration_requests", entity_id: request.id, action: "registration.request_email",
      new_values: { status: "sent", sentAt: result!.sentAt, to: "inbox@example.test", subject: email.data.subject },
    });
  });

  it("fără `CONTACT_INBOX`, căsuța de rezervă este contact@habitoo.ro", async () => {
    vi.stubEnv("CONTACT_INBOX", undefined as never);
    sendTemplateEmail.mockResolvedValue({ sent: true });
    await notifyRegistrationRequest(userDb(request).db, "user-1");
    expect(sendTemplateEmail.mock.calls[0]![1]).toBe("contact@habitoo.ro");
  });

  it("fără cerere în așteptare nu trimite și nu scrie nimic", async () => {
    expect(await notifyRegistrationRequest(userDb(null).db, "user-1")).toBeNull();
    expect(await notifyRegistrationRequest(userDb(null, { message: "citire" }).db, "user-1")).toBeNull();
    expect(sendTemplateEmail).not.toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalled();
  });

  it("o trimitere eșuată se înregistrează ca `failed` și nu aruncă", async () => {
    sendTemplateEmail.mockRejectedValue(new Error("furnizor"));
    const result = await notifyRegistrationRequest(userDb(request).db, "user-1");
    expect(result).toMatchObject({ status: "failed", sentAt: null });
    expect(auditInsert.mock.calls[0]![1]).toMatchObject({ action: "registration.request_email", new_values: { status: "failed", sentAt: null } });
  });

  it("un email fără adresă de răspuns pleacă fără `replyTo`", async () => {
    sendTemplateEmail.mockResolvedValue({ sent: true });
    await notifyRegistrationRequest(userDb({ ...request, email: null }).db, "user-1");
    expect(sendTemplateEmail.mock.calls[0]![2]).not.toHaveProperty("replyTo");
  });
});

describe("funcția de server și pagina", () => {
  const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
  it("funcția e autentificată și nu primește date din browser", () => {
    const source = read("src/lib/registration-requests.functions.ts");
    expect(source).toContain(".middleware([requireSupabaseAuth])");
    expect(source).not.toMatch(/inputValidator|\bdata\b\s*[,}:.]/);
    expect(source).toContain("notifyRegistrationRequest(context.supabase, context.userId)");
  });
  it("pagina o apelează fără argumente, după RPC, fără să aștepte rezultatul", () => {
    const source = read("src/routes/_authenticated/onboarding.tsx");
    expect(source).toContain("void notifyPlatform().catch(() => {});");
    expect(source.indexOf('supabase.rpc("submit_agency_registration_request"')).toBeLessThan(source.indexOf("void notifyPlatform()"));
    expect(source.indexOf("toastError(error);")).toBeLessThan(source.indexOf("void notifyPlatform()"));
  });
});
