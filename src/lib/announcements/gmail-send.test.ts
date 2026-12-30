/**
 * NW6 — newsletterul pleacă prin Gmail-ul platformei. Gmail este simulat: niciun e-mail real nu pleacă din aceste teste.
 * Numai date inventate.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildWorkspaceGmailMime, sendWorkspaceGmail, type WorkspaceGmailMessage } from "@/lib/gmail/gmail-workspace.server";
import { ANNOUNCEMENT_REPLY_TO, renderAnnouncementEmail } from "./content";
import {
  ANNOUNCEMENT_FROM_ADDRESS, DELIVERED_NOTE, SEND_HOLD_MESSAGES, SEND_UNKNOWN_MESSAGE, announcementHeaders, holdNotice, newsletterState,
  sendAnnouncementViaGmail, type GmailLikeMessage, type GmailLikeResult, type WorkerHold,
} from "./gmail-send";
import { deliveredOf } from "./results";
import { sendAnnouncementTestCore } from "./test-send";
import { runAnnouncementWorker, type ClaimedRecipient } from "./worker";

const TOKEN = (n: number) => String(n).padStart(64, "a");
type Row = ClaimedRecipient & { status: string; error?: string; retryable?: boolean };
const row = (n: number, category = "features"): Row => ({
  recipient_id: `r${n}`, announcement_id: "a1", email: `u${n}@example.com`, token: TOKEN(n), category,
  subject: "Noutate inventată", body: "Text inventat", button_label: null, button_url: null, status: "pending",
});

/** Coada din baza de date și Gmail-ul, simulate. Un rând luat nu mai poate fi luat; oprirea ține până la reluare. */
function world(rows: Row[], gmail: (msg: GmailLikeMessage) => GmailLikeResult | Promise<GmailLikeResult> = () => ({ ok: true, gmailMessageId: "g1" })) {
  const sent: GmailLikeMessage[] = [];
  const state = { hold: null as WorkerHold | null };
  const deps = {
    claim: async () => { if (state.hold) return null; const r = rows.find((x) => x.status === "pending"); if (r) r.status = "sending"; return r ?? null; },
    send: (m: { fromName: string; to: string; subject: string; html: string; text: string; headers: Record<string, string> }) =>
      sendAnnouncementViaGmail(m, async (msg) => { sent.push(msg); return gmail(msg); }),
    result: async (id: string, r: { ok: boolean; error?: string; retryable?: boolean }) => {
      const x = rows.find((y) => y.recipient_id === id)!;
      x.status = r.ok ? "sent" : "failed";
      if (r.error) x.error = r.error;
      x.retryable = r.retryable ?? false;
    },
    hold: async (id: string, reason: WorkerHold) => {
      state.hold = reason;
      const x = rows.find((y) => y.recipient_id === id)!;
      if ((reason === "quota" || reason === "unavailable") && x.status === "sending") x.status = "pending";
    },
    sleep: async () => {},
    now: () => 0,
  };
  /** „Reia cei eșuați”: numai cei reluabili, iar oprirea se ridică. */
  const retry = () => { state.hold = null; for (const r of rows) if (r.status === "failed" && r.retryable) r.status = "pending"; };
  return { deps, sent, rows, state, retry };
}
const refuse = (status: number): GmailLikeResult => ({ ok: false, error: "x", status, certain: status < 500 });

describe("trimiterea prin Gmail-ul platformei", () => {
  it("fiecare destinatar primește e-mailul o singură dată, de la „Habitoo” <contact@…>, cu Reply-To și antetele de dezabonare", async () => {
    const w = world([row(1), row(2)]);
    expect(await runAnnouncementWorker(w.deps)).toEqual({ sent: 2, failed: 0, stopped: "idle" });
    expect(w.sent.map((m) => m.to)).toEqual(["u1@example.com", "u2@example.com"]);
    for (const [i, m] of w.sent.entries()) {
      expect(m.from).toBe(`Habitoo <${ANNOUNCEMENT_FROM_ADDRESS}>`);
      expect(m.replyTo).toBe(ANNOUNCEMENT_REPLY_TO);
      expect(m.html).toContain("Text inventat");
      expect(m.text).toContain("Text inventat");
      expect(m.headers["List-Unsubscribe"]).toContain(TOKEN(i + 1));
      expect(m.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
      expect(Object.keys(m.headers).sort()).toEqual(["List-Unsubscribe", "List-Unsubscribe-Post"]);
    }
    // O a doua rulare nu mai găsește pe nimeni.
    expect(await runAnnouncementWorker(w.deps)).toEqual({ sent: 0, failed: 0, stopped: "idle" });
    expect(w.sent).toHaveLength(2);
  });

  it("mesajul MIME păstrează HTML, text simplu, Reply-To, List-Unsubscribe și List-Unsubscribe-Post", async () => {
    const w = world([row(1)]);
    await runAnnouncementWorker(w.deps);
    const mime = buildWorkspaceGmailMime(w.sent[0] as WorkspaceGmailMessage, "b");
    const head = mime.slice(0, mime.indexOf("\r\n\r\n"));
    expect(head).toContain(`From: "Habitoo" <${ANNOUNCEMENT_FROM_ADDRESS}>`);
    expect(head).toContain(`Reply-To: ${ANNOUNCEMENT_REPLY_TO}`);
    expect(head).toMatch(/\r\nList-Unsubscribe: <https:\/\/[^>\r\n]+>/);
    expect(head).toContain("\r\nList-Unsubscribe-Post: List-Unsubscribe=One-Click");
    expect(mime).toContain('Content-Type: text/plain; charset="UTF-8"');
    expect(mime).toContain('Content-Type: text/html; charset="UTF-8"');
  });

  it("antetele: numai cele două nume din listă, fără CR/LF și fără alte caractere", async () => {
    expect(announcementHeaders({ "List-Unsubscribe": "<https://exemplu.test/u>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" })).not.toBeNull();
    expect(announcementHeaders({})).toEqual({});
    expect(announcementHeaders({ "X-Altceva": "1" })).toBeNull();
    expect(announcementHeaders({ Bcc: "altcineva@example.com" })).toBeNull();
    expect(announcementHeaders({ "List-Unsubscribe": "<https://exemplu.test/u>\r\nBcc: altcineva@example.com" })).toBeNull();
    expect(announcementHeaders({ "List-Unsubscribe": "<https://exemplu.test/ă>" })).toBeNull();
    const send = vi.fn(async (): Promise<GmailLikeResult> => ({ ok: true, gmailMessageId: "g" }));
    const r = await sendAnnouncementViaGmail({ fromName: "Habitoo", to: "u@example.com", subject: "S", html: "<p>h</p>", text: "t", headers: { "List-Unsubscribe": "a\nb" } }, send);
    expect(r).toMatchObject({ ok: false, certain: true });
    expect(send).not.toHaveBeenCalled();
  });

  it.each([[401, "auth"], [403, "forbidden"]] as const)("%i oprește lotul după primul refuz; ceilalți rămân neatinși și se pot relua", async (status, hold) => {
    const w = world([row(1), row(2), row(3)], () => refuse(status));
    expect(await runAnnouncementWorker(w.deps)).toEqual({ sent: 0, failed: 1, stopped: hold });
    expect(w.sent).toHaveLength(1);
    expect(w.rows.map((r) => r.status)).toEqual(["failed", "pending", "pending"]);
    expect(w.rows[0]).toMatchObject({ retryable: true, error: SEND_HOLD_MESSAGES[hold] });
    expect(w.rows[0]!.error).toContain("Verifică Gmail în SuperAdmin.");
    // Lucrătorul programat nu mai ia pe nimeni până la „Reia cei eșuați”.
    expect(await runAnnouncementWorker(w.deps)).toEqual({ sent: 0, failed: 0, stopped: "idle" });
    expect(w.sent).toHaveLength(1);
  });

  it("configurarea lipsă oprește lotul la fel, cu motivul pe înțeles", async () => {
    const w = world([row(1), row(2)], () => ({ ok: false, error: "Gmail-ul platformei nu este configurat.", kind: "auth", certain: true, reason: "config" }));
    expect(await runAnnouncementWorker(w.deps)).toEqual({ sent: 0, failed: 1, stopped: "config" });
    expect(w.rows[0]!.error).toBe("Contul de e-mail Habitoo nu este conectat. Verifică Gmail în SuperAdmin.");
    expect(w.rows[1]!.status).toBe("pending");
  });

  it("reluarea după un refuz trimite fiecăruia o singură dată", async () => {
    let connected = false;
    const w = world([row(1), row(2), row(3)], () => (connected ? { ok: true, gmailMessageId: "g" } : refuse(401)));
    await runAnnouncementWorker(w.deps);
    connected = true; w.retry();
    expect(await runAnnouncementWorker(w.deps)).toEqual({ sent: 3, failed: 0, stopped: "idle" });
    const delivered = w.sent.slice(1).map((m) => m.to).sort();
    expect(delivered).toEqual(["u1@example.com", "u2@example.com", "u3@example.com"]);
    w.retry();
    expect(await runAnnouncementWorker(w.deps)).toEqual({ sent: 0, failed: 0, stopped: "idle" });
  });

  it.each([
    ["5xx", () => refuse(503)],
    ["conexiune întreruptă", () => ({ ok: false, error: "Gmail nu a putut fi contactat." }) as GmailLikeResult],
    ["timp depășit", () => { throw new Error("timeout"); }],
  ])("rezultatul necunoscut (%s) nu se reia și nu îi consumă pe ceilalți", async (_name, gmail) => {
    const w = world([row(1), row(2), row(3)], gmail);
    expect(await runAnnouncementWorker(w.deps)).toEqual({ sent: 0, failed: 1, stopped: "unavailable" });
    expect(w.rows[0]).toMatchObject({ status: "failed", retryable: false, error: SEND_UNKNOWN_MESSAGE });
    expect(w.rows.slice(1).map((r) => r.status)).toEqual(["pending", "pending"]);
    w.retry();
    expect(w.rows[0]!.status).toBe("failed");
    expect(await runAnnouncementWorker({ ...w.deps, send: async () => ({ ok: true as const, providerMessageId: "g" }) })).toMatchObject({ sent: 2 });
    expect(w.rows.map((r) => r.status)).toEqual(["failed", "sent", "sent"]);
  });

  it("429: destinatarul rămâne în așteptare, iar trimiterea continuă a doua zi", async () => {
    const w = world([row(1), row(2)], () => refuse(429));
    expect(await runAnnouncementWorker(w.deps)).toEqual({ sent: 0, failed: 0, stopped: "quota" });
    expect(w.rows.map((r) => r.status)).toEqual(["pending", "pending"]);
    expect(w.state.hold).toBe("quota");
    expect(SEND_HOLD_MESSAGES.quota).toContain("continuă singură mâine");
  });
});

describe("cu Gmail simulat la nivel de rețea", () => {
  const calls: { url: string; body: string | null }[] = [];
  const stub = (sendStatus: number, profileStatus = 200) => vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), body: typeof init?.body === "string" ? init.body : null });
    if (String(url).endsWith("/profile")) return new Response(JSON.stringify({ emailAddress: ANNOUNCEMENT_FROM_ADDRESS }), { status: profileStatus });
    return new Response(JSON.stringify(sendStatus === 200 ? { id: "gmail-1" } : { error: {} }), { status: sendStatus });
  }));
  const mail = { fromName: "Habitoo", to: "u1@example.com", subject: "Noutate", html: "<p>Salut</p>", text: "Salut", headers: { "List-Unsubscribe": "<https://exemplu.test/u>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } };
  beforeEach(() => { calls.length = 0; vi.stubEnv("LOVABLE_API_KEY", "test-a"); vi.stubEnv("GOOGLE_MAIL_API_KEY", "test-b"); vi.spyOn(console, "error").mockImplementation(() => {}); });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("trimite un singur mesaj, numai către Gmail, niciodată către Mailgun", async () => {
    stub(200);
    expect(await sendAnnouncementViaGmail(mail, sendWorkspaceGmail)).toEqual({ ok: true, providerMessageId: "gmail-1" });
    expect(calls.filter((c) => c.url.endsWith("/messages/send"))).toHaveLength(1);
    expect(calls.every((c) => c.url.startsWith("https://connector-gateway.lovable.dev/google_mail/"))).toBe(true);
    const raw = (JSON.parse(calls.find((c) => c.body)!.body!) as { raw: string }).raw;
    const mime = Buffer.from(raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    expect(mime).toContain("List-Unsubscribe: <https://exemplu.test/u>");
    expect(mime).toContain(`Reply-To: ${ANNOUNCEMENT_REPLY_TO}`);
  });
  it.each([[401, "auth"], [403, "forbidden"], [429, "quota"]] as const)("refuzul %i este sigur și oprește lotul", async (status, hold) => {
    stub(status);
    expect(await sendAnnouncementViaGmail(mail, sendWorkspaceGmail)).toEqual({ ok: false, error: SEND_HOLD_MESSAGES[hold], certain: true, hold });
  });
  it("500 la trimitere este rezultat necunoscut", async () => {
    stub(500);
    expect(await sendAnnouncementViaGmail(mail, sendWorkspaceGmail)).toEqual({ ok: false, error: SEND_UNKNOWN_MESSAGE, certain: false });
  });
  it("contul neconectat se vede înainte de trimitere: nimic nu pleacă", async () => {
    stub(200, 401);
    expect(await sendAnnouncementViaGmail(mail, sendWorkspaceGmail)).toMatchObject({ ok: false, certain: true, hold: "auth" });
    expect(calls.some((c) => c.url.endsWith("/messages/send"))).toBe(false);
  });
  it("fără chei: configurare lipsă, fără nicio cerere", async () => {
    vi.stubEnv("GOOGLE_MAIL_API_KEY", ""); stub(200);
    expect(await sendAnnouncementViaGmail(mail, sendWorkspaceGmail)).toMatchObject({ ok: false, certain: true, hold: "config", error: "Contul de e-mail Habitoo nu este conectat. Verifică Gmail în SuperAdmin." });
    expect(calls).toHaveLength(0);
  });
  it("outreach primește același răspuns ca înainte, cu aceleași câmpuri", async () => {
    stub(401);
    const r = await sendWorkspaceGmail({ from: `Exemplu <${ANNOUNCEMENT_FROM_ADDRESS}>`, to: "agentie@example.com", subject: "S", text: "t" });
    expect(r).toMatchObject({ ok: false, kind: "auth", error: "Conexiunea Gmail a platformei a expirat sau nu mai este validă. Reconectează contul Gmail." });
    vi.unstubAllGlobals(); stub(429);
    expect(await sendWorkspaceGmail({ from: ANNOUNCEMENT_FROM_ADDRESS, to: "agentie@example.com", subject: "S", text: "t" })).toMatchObject({ ok: false, kind: "quota" });
    vi.unstubAllGlobals(); stub(200);
    expect(await sendWorkspaceGmail({ from: ANNOUNCEMENT_FROM_ADDRESS, to: "agentie@example.com", subject: "S", text: "t" })).toEqual({ ok: true, gmailMessageId: "gmail-1" });
  });
});

describe("testul propriu", () => {
  const ctx = (ok = true) => ({ supabase: { rpc: async () => ({ data: ok, error: null }) }, claims: { email: "Super@Habitoo.test" } });
  const data = { category: "features", subject: "Noutate", body: "Text inventat" };
  it("pleacă prin Gmail, un singur e-mail, către adresa superadminului", async () => {
    const sent: GmailLikeMessage[] = [];
    const r = await sendAnnouncementTestCore(data, ctx(), (m) => sendAnnouncementViaGmail(m, async (msg) => { sent.push(msg); return { ok: true, gmailMessageId: "g" }; }));
    expect(r).toEqual({ ok: true, to: "super@habitoo.test" });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "super@habitoo.test", from: `Habitoo <${ANNOUNCEMENT_FROM_ADDRESS}>`, replyTo: ANNOUNCEMENT_REPLY_TO });
  });
  it("la refuz, superadminul vede motivul pe înțeles, nu „Trimiterea emailului a eșuat.”", async () => {
    const r = await sendAnnouncementTestCore(data, ctx(), (m) => sendAnnouncementViaGmail(m, async () => refuse(401)));
    expect(r).toEqual({ ok: false, error: "Contul de e-mail Habitoo nu este conectat. Verifică Gmail în SuperAdmin." });
  });
  it("e-mailul de test nu are antete de dezabonare", () => {
    expect(renderAnnouncementEmail({ ...data, buttonLabel: null, buttonUrl: null }, { test: true }).headers).toEqual({});
  });
});

describe("ce vede superadminul", () => {
  it("„Netrimisă” când toate trimiterile au eșuat, nu „Trimisă”", () => {
    expect(newsletterState({ status: "sent", accepted: 0, failed: 15 })).toEqual({ label: "Netrimisă", tone: "bad" });
    expect(newsletterState({ status: "sent", accepted: 14, failed: 1 }).label).toBe("Trimisă");
    expect(newsletterState({ status: "sent", accepted: 0, failed: 0 }).label).toBe("Trimisă");
    expect(newsletterState({ status: "sending", accepted: 0, failed: 1, hold: "auth" }).label).toBe("Netrimisă");
    expect(newsletterState({ status: "sending", accepted: 4, failed: 1, hold: "forbidden" }).label).toBe("Oprită");
    expect(newsletterState({ status: "sending", accepted: 4, failed: 0, hold: "daily_limit" }).label).toBe("Continuă mâine");
    expect(newsletterState({ status: "sending", accepted: 4, failed: 0 }).label).toBe("În trimitere");
  });
  it("explică oprirea numai cât trimiterea stă", () => {
    expect(holdNotice("sending", "daily_limit")).toContain("continuă singură mâine");
    expect(holdNotice("sending", "auth")).toBe("Contul de e-mail Habitoo nu este conectat. Verifică Gmail în SuperAdmin.");
    expect(holdNotice("sent", "auth")).toBe("");
    expect(holdNotice("sending", null)).toBe("");
    expect(holdNotice("sending", "altceva")).toBe("");
  });
  it("„Livrate” apare „–”, cu explicație, nu 0", () => {
    expect(deliveredOf(null, 12)).toBe("–");
    expect(DELIVERED_NOTE).toContain("Gmail nu confirmă livrarea");
  });
});
