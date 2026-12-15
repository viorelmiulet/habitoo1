/** NL1 — trimiterea comunicărilor cu Mailgun simulat: niciun email real nu pleacă din aceste teste. */
import { describe, expect, it, vi } from "vitest";
import { runAnnouncementWorker, type AnnouncementSendResult, type ClaimedRecipient } from "./worker";
import { sendAnnouncementTestCore } from "./test-send";
import { unsubscribePageUrl } from "./content";

const TOKEN = (n: number) => String(n).padStart(64, "a");
type Row = ClaimedRecipient & { status: string; error?: string; retryable?: boolean };
const row = (n: number, category = "features"): Row => ({
  recipient_id: `r${n}`, announcement_id: "a1", email: `u${n}@example.com`, token: TOKEN(n), category,
  subject: "Noutate", body: "Text", button_label: null, button_url: null, status: "pending",
});

/** Coada din baza de date, simulată: un rând luat trece în „sending” și nu mai poate fi luat. */
function harness(rows: Row[], outcome: (to: string) => AnnouncementSendResult | Promise<AnnouncementSendResult> = () => ({ ok: true, providerMessageId: "m" })) {
  let clock = 0;
  const sent: { to: string; subject: string; html: string; headers: Record<string, string>; fromName: string }[] = [];
  const sleeps: number[] = [];
  const deps = {
    claim: async () => { const r = rows.find((x) => x.status === "pending"); if (r) r.status = "sending"; return r ?? null; },
    send: vi.fn(async (m: { to: string; subject: string; html: string; headers: Record<string, string>; fromName: string }) => { sent.push(m); return outcome(m.to); }),
    result: async (id: string, r: { ok: boolean; error?: string; retryable?: boolean }) => {
      const x = rows.find((y) => y.recipient_id === id)!;
      x.status = r.ok ? "sent" : "failed";
      if (r.error) x.error = r.error;
      x.retryable = r.retryable ?? false;
    },
    sleep: async (ms: number) => { sleeps.push(ms); clock += ms; },
    now: () => clock,
  };
  return { deps, sent, sleeps, rows };
}

describe("lucrătorul comunicărilor", () => {
  it("ține starea fiecărui destinatar: trimis sau eșuat cu motiv", async () => {
    const h = harness([row(1), row(2), row(3)], (to) => (to === "u2@example.com" ? { ok: false, error: "Trimiterea emailului a eșuat.", code: 400 } : { ok: true, providerMessageId: "m" }));
    const run = await runAnnouncementWorker(h.deps);
    expect(run).toEqual({ sent: 2, failed: 1, stopped: "idle" });
    expect(h.rows.map((r) => r.status)).toEqual(["sent", "failed", "sent"]);
    expect(h.rows[1]).toMatchObject({ error: "Trimiterea emailului a eșuat.", retryable: true });
  });
  it("expeditorul e Habitoo și fiecare destinatar primește propriul link de dezabonare", async () => {
    const h = harness([row(1), row(2)]);
    await runAnnouncementWorker(h.deps);
    expect(h.sent.map((m) => m.fromName)).toEqual(["Habitoo", "Habitoo"]);
    expect(h.sent[0]!.html).toContain(unsubscribePageUrl(TOKEN(1)));
    expect(h.sent[0]!.html).not.toContain(TOKEN(2));
    expect(h.sent[1]!.headers["List-Unsubscribe"]).toContain(TOKEN(2));
  });
  it("reluarea nu trimite niciun email a doua oară", async () => {
    const h = harness([row(1), row(2), row(3)]);
    await runAnnouncementWorker(h.deps, { max: 2 });
    await runAnnouncementWorker(h.deps);
    await runAnnouncementWorker(h.deps);
    expect(h.sent.map((m) => m.to).sort()).toEqual(["u1@example.com", "u2@example.com", "u3@example.com"]);
  });
  it("două rulări simultane nu trimit același email de două ori", async () => {
    const h = harness(Array.from({ length: 6 }, (_, i) => row(i + 1)));
    await Promise.all([runAnnouncementWorker(h.deps), runAnnouncementWorker(h.deps)]);
    expect(new Set(h.sent.map((m) => m.to)).size).toBe(6);
    expect(h.sent).toHaveLength(6);
  });
  it("o trimitere întreruptă rămâne eșuată, fără reluare automată sau manuală", async () => {
    const h = harness([row(1)], () => { throw new Error("conexiune pierdută"); });
    await runAnnouncementWorker(h.deps);
    await runAnnouncementWorker(h.deps);
    expect(h.deps.send).toHaveBeenCalledTimes(1);
    expect(h.rows[0]).toMatchObject({ status: "failed", retryable: false });
    expect(h.rows[0]!.error).toContain("nu se retrimite automat");
  });
  it("ritm limitat: pauză între emailuri și un număr maxim pe rulare", async () => {
    const h = harness(Array.from({ length: 10 }, (_, i) => row(i + 1)));
    const run = await runAnnouncementWorker(h.deps, { max: 4, spacingMs: 1000 });
    expect(run).toEqual({ sent: 4, failed: 0, stopped: "limit" });
    expect(h.sleeps).toEqual([1000, 1000, 1000]);
    expect(h.rows.filter((r) => r.status === "pending")).toHaveLength(6);
  });
  it("se oprește la limita de timp a rulării", async () => {
    const h = harness(Array.from({ length: 10 }, (_, i) => row(i + 1)));
    const run = await runAnnouncementWorker(h.deps, { spacingMs: 1000, budgetMs: 2500 });
    expect(run.stopped).toBe("budget");
    expect(run.sent).toBe(3);
  });
});

describe("„Trimite-mi un test”", () => {
  const content = { category: "features", subject: "Noutate", body: "Text" };
  const ctx = (superadmin: boolean, email: unknown = "admin@habitoo.test") => ({
    supabase: { rpc: async () => ({ data: superadmin, error: null }) }, claims: { email },
  });
  it("pleacă un singur email, doar către adresa superadminului, fără link de dezabonare", async () => {
    const send = vi.fn(async (_m: { to: string; subject: string; html: string; headers: Record<string, string> }) => ({ ok: true }));
    const r = await sendAnnouncementTestCore(content, ctx(true), send);
    expect(r).toEqual({ ok: true, to: "admin@habitoo.test" });
    expect(send).toHaveBeenCalledTimes(1);
    const m = send.mock.calls[0]![0];
    expect(m.to).toBe("admin@habitoo.test");
    expect(m.subject).toBe("[TEST] Noutate");
    expect(m.html).not.toContain("dezabonare-noutati");
    expect(m.headers).toEqual({});
  });
  it("un utilizator obișnuit nu poate trimite testul", async () => {
    const send = vi.fn(async (_m: { to: string; subject: string; html: string; headers: Record<string, string> }) => ({ ok: true }));
    await expect(sendAnnouncementTestCore(content, ctx(false), send)).rejects.toThrow("Acces permis exclusiv Superadminului.");
    expect(send).not.toHaveBeenCalled();
  });
  it("nu trimite o comunicare incompletă sau fără adresă", async () => {
    const send = vi.fn(async (_m: { to: string; subject: string; html: string; headers: Record<string, string> }) => ({ ok: true }));
    expect((await sendAnnouncementTestCore({ ...content, body: "" }, ctx(true), send)).ok).toBe(false);
    expect((await sendAnnouncementTestCore(content, ctx(true, null), send)).ok).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });
});
