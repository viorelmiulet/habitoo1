import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Toate datele sunt fictive; trimiterea este simulată, baza de date ține doar în memorie și nimic nu ajunge la Meta. */
const sendTemplateEmail = vi.fn(async (..._args: unknown[]) => ({ sent: true }));
vi.mock("@/lib/email-templates/send-email", () => ({ sendTemplateEmail: (...args: unknown[]) => sendTemplateEmail(...args) }));

type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
function query(table: string) {
  const filters: [string, string, unknown][] = [];
  const pending: (() => void)[] = [];
  const flush = () => { while (pending.length) pending.shift()!(); };
  const match = (r: Row) => filters.every(([op, col, value]) => (op === "eq" ? r[col] === value : (value as unknown[]).includes(r[col])));
  const rows = () => (db[table] ?? []).filter(match);
  const q = {
    select: () => q,
    eq: (c: string, v: unknown) => { filters.push(["eq", c, v]); return q; },
    in: (c: string, v: unknown) => { filters.push(["in", c, v]); return q; },
    insert: (raw: Row) => { (db[table] ??= []).push({ status: "pending", created_at: "2026-12-24T20:14:00Z", ...raw }); return q; },
    update: (patch: Row) => { pending.push(() => { for (const r of rows()) Object.assign(r, patch); }); return q; },
    delete: () => { pending.push(() => { db[table] = (db[table] ?? []).filter((r) => !match(r)); }); return q; },
    maybeSingle: async () => { flush(); return { data: rows()[0] ?? null, error: null }; },
    then: (resolve: (value: unknown) => unknown) => { const data = rows(); flush(); return Promise.resolve({ data, error: null }).then(resolve); },
  };
  return q;
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (table: string) => query(table) } }));

import { deletedConnectionsLabel, metaDataDeletionEmail, metaDeletionAuditId } from "./data-deletion-email";
import { Route } from "@/routes/api/public/meta/data-deletion";

const SECRET = "secret-de-test";
const META_USER = "900000000000001";
const ORG_A = "11111111-1111-4111-8111-111111111111";
const ORG_B = "22222222-2222-4222-8222-222222222222";
const CODE = "0123456789abcdef01234567";
const values = (rows: { label: string; value: string }[]) => Object.fromEntries(rows.map((r) => [r.label, r.value]));

describe("conținutul emailului", () => {
  it("o conexiune ștearsă: subiect, rânduri, link, cheie", () => {
    const email = metaDataDeletionEmail({ code: CODE, deletedConnections: 1, agencies: ["Agenția Exemplu"], status: "completed", receivedAt: "2026-12-24T20:14:00Z" });
    expect(email.data.subject).toBe("Ștergere de date cerută prin Meta: 1 conexiune ștearsă");
    expect(email.data.rows.map((r) => r.label)).toEqual(["Cod de confirmare", "Agenții afectate", "Stare", "Primită la"]);
    expect(values(email.data.rows)).toEqual({ "Cod de confirmare": CODE, "Agenții afectate": "Agenția Exemplu", "Stare": "Finalizată", "Primită la": "24.12.2026, 22:14" });
    expect(email.data.actionLabel).toBe("Vezi starea cererii");
    expect(email.data.actionUrl).toBe(`https://www.habitoo.ro/stergere-date?cod=${CODE}`);
    expect(email.idempotencyKey).toBe(`meta-data-deletion-${CODE}`);
    expect(email).not.toHaveProperty("replyTo");
  });

  it("mai multe conexiuni: numele agențiilor, fiecare o dată", () => {
    const email = metaDataDeletionEmail({ code: CODE, deletedConnections: 3, agencies: ["Agenția Exemplu", "Altă Agenție", "Agenția Exemplu"], status: "completed", receivedAt: "2026-12-24T20:14:00Z" });
    expect(email.data.subject).toBe("Ștergere de date cerută prin Meta: 3 conexiuni șterse");
    expect(values(email.data.rows)["Agenții afectate"]).toBe("Agenția Exemplu, Altă Agenție");
    expect(deletedConnectionsLabel(24)).toBe("24 de conexiuni șterse");
    expect(deletedConnectionsLabel(101)).toBe("101 conexiuni șterse");
  });

  it("nicio conexiune: „nicio conexiune găsită” și „niciuna”", () => {
    const email = metaDataDeletionEmail({ code: CODE, deletedConnections: 0, agencies: [], status: "pending", receivedAt: "2026-12-24T20:14:00Z" });
    expect(email.data.subject).toBe("Ștergere de date cerută prin Meta: nicio conexiune găsită");
    expect(values(email.data.rows)).toMatchObject({ "Agenții afectate": "niciuna", "Stare": "În lucru" });
  });

  it("dovada din jurnal are un identificator stabil, făcut din cod", () => {
    expect(metaDeletionAuditId(CODE)).toBe("01234567-89ab-cdef-0123-456700000000");
    expect(metaDeletionAuditId(CODE)).toBe(metaDeletionAuditId(CODE));
  });
});

function signed(payload: object, secret = SECRET) {
  const p = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${createHmac("sha256", secret).update(p).digest("base64url")}.${p}`;
}
const post = (signedRequest: string) => (Route.options.server!.handlers as unknown as { POST: (input: { request: Request }) => Promise<Response> }).POST({
  request: new Request("https://example.test/api/public/meta/data-deletion", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signed_request: signedRequest }) }),
});
const valid = () => signed({ algorithm: "HMAC-SHA256", user_id: META_USER });
const emailAudits = () => (db["audit_logs"] ?? []).filter((a) => a["action"] === "meta.data_deletion_email");

describe("ruta cererii de ștergere", () => {
  beforeEach(() => {
    for (const key of Object.keys(db)) delete db[key];
    db["organizations"] = [{ id: ORG_A, name: "Agenția Exemplu" }, { id: ORG_B, name: "Altă Agenție" }];
    db["meta_connections"] = [
      { organization_id: ORG_A, meta_user_id: META_USER },
      { organization_id: ORG_B, meta_user_id: META_USER },
      { organization_id: ORG_B, meta_user_id: "900000000000002" },
    ];
    sendTemplateEmail.mockReset().mockResolvedValue({ sent: true });
    vi.stubEnv("META_APP_SECRET", SECRET);
    vi.stubEnv("CONTACT_INBOX", "inbox@example.test");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("cerere validă: șterge, răspunde ca înainte și trimite un email fără identificatorul Meta", async () => {
    const response = await post(valid());
    expect(response.status).toBe(200);
    const body = (await response.json()) as { url: string; confirmation_code: string };
    expect(Object.keys(body).sort()).toEqual(["confirmation_code", "url"]);
    expect(body.confirmation_code).toMatch(/^[0-9a-f]{24}$/);
    expect(body.url).toBe(`https://www.habitoo.ro/stergere-date?cod=${body.confirmation_code}`);
    expect(db["meta_connections"]).toEqual([{ organization_id: ORG_B, meta_user_id: "900000000000002" }]);
    expect(db["meta_data_deletion_requests"]![0]).toMatchObject({ confirmation_code: body.confirmation_code, status: "completed" });

    expect(sendTemplateEmail).toHaveBeenCalledTimes(1);
    const [template, to, options] = sendTemplateEmail.mock.calls[0] as [string, string, { templateData: { subject: string; rows: { label: string; value: string }[]; actionUrl: string }; idempotencyKey: string; replyTo?: string }];
    expect([template, to]).toEqual(["platform-request", "inbox@example.test"]);
    expect(options.templateData.subject).toBe("Ștergere de date cerută prin Meta: 2 conexiuni șterse");
    expect(values(options.templateData.rows)).toMatchObject({ "Cod de confirmare": body.confirmation_code, "Agenții afectate": "Agenția Exemplu, Altă Agenție", "Stare": "Finalizată", "Primită la": "24.12.2026, 22:14" });
    expect(options.templateData.actionUrl).toBe(body.url);
    expect(options.idempotencyKey).toBe(`meta-data-deletion-${body.confirmation_code}`);
    expect(options.replyTo).toBeUndefined();
    expect(JSON.stringify(sendTemplateEmail.mock.calls)).not.toContain(META_USER);
    expect(emailAudits()).toEqual([expect.objectContaining({ entity: "meta_data_deletion_requests", organization_id: null, actor_id: null, new_values: expect.objectContaining({ status: "sent" }) })]);
    expect(JSON.stringify(emailAudits())).not.toContain(META_USER);
    expect((db["audit_logs"] ?? []).filter((a) => a["action"] === "meta.data_deleted")).toHaveLength(2);
  });

  it("fără conexiuni: emailul spune că nu s-a găsit niciuna", async () => {
    db["meta_connections"] = [];
    expect((await post(valid())).status).toBe(200);
    const options = sendTemplateEmail.mock.calls[0]![2] as { templateData: { subject: string; rows: { label: string; value: string }[] } };
    expect(options.templateData.subject).toBe("Ștergere de date cerută prin Meta: nicio conexiune găsită");
    expect(values(options.templateData.rows)["Agenții afectate"]).toBe("niciuna");
  });

  it("semnătură invalidă: 400, nimic șters, niciun email", async () => {
    const response = await post(signed({ algorithm: "HMAC-SHA256", user_id: META_USER }, "alt-secret"));
    expect(response.status).toBe(400);
    expect(db["meta_connections"]).toHaveLength(3);
    expect(db["meta_data_deletion_requests"] ?? []).toEqual([]);
    expect(sendTemplateEmail).not.toHaveBeenCalled();
    expect(db["audit_logs"] ?? []).toEqual([]);
  });

  it("o trimitere eșuată nu schimbă răspunsul rutei și nici ștergerea", async () => {
    sendTemplateEmail.mockRejectedValue(new Error("serviciu indisponibil"));
    const response = await post(valid());
    expect(response.status).toBe(200);
    const body = (await response.json()) as { url: string; confirmation_code: string };
    expect(body.url).toBe(`https://www.habitoo.ro/stergere-date?cod=${body.confirmation_code}`);
    expect(db["meta_connections"]).toHaveLength(1);
    expect(db["meta_data_deletion_requests"]![0]).toMatchObject({ status: "completed" });
    expect(emailAudits()).toEqual([expect.objectContaining({ new_values: expect.objectContaining({ status: "failed", sentAt: null }) })]);
  });
});
