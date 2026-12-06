import { describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { GATEWAY_LOGGED_OUT_MESSAGE, GATEWAY_RISK_MESSAGE, mapGatewayEvent, verifyGatewaySignature } from "./gateway-events";
import { deleteSession, getSession, sendText, startSession } from "./gateway.server";
import { handleGatewayWebhookPost } from "./gateway-webhook.server";

const SECRET = "test-webhook-secret";
const NOW = Date.parse("2026-12-06T20:00:00.000Z");
const NOW_ISO = new Date(NOW).toISOString();
const sign = (body: string, ts: string, secret = SECRET) => "sha256=" + createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
const ev = (event: string, data: Record<string, unknown> = {}) => ({ event, sessionId: "sess-1", data, ts: NOW });

describe("semnătura gateway-ului", () => {
  const body = JSON.stringify(ev("session.qr", { qr: "QR" }));
  const ts = String(Math.floor(NOW / 1000));

  it("acceptă semnătura corectă, cu timestamp în secunde sau milisecunde", () => {
    expect(verifyGatewaySignature(body, ts, sign(body, ts), SECRET, NOW)).toBe(true);
    expect(verifyGatewaySignature(body, String(NOW), sign(body, String(NOW)), SECRET, NOW)).toBe(true);
  });
  it("respinge semnătura greșită, alt secret, corp schimbat sau antete lipsă", () => {
    expect(verifyGatewaySignature(body, ts, sign(body, ts, "alt-secret"), SECRET, NOW)).toBe(false);
    expect(verifyGatewaySignature(body + " ", ts, sign(body, ts), SECRET, NOW)).toBe(false);
    expect(verifyGatewaySignature(body, ts, sign(body, ts).slice(7), SECRET, NOW)).toBe(false);
    expect(verifyGatewaySignature(body, null, sign(body, ts), SECRET, NOW)).toBe(false);
    expect(verifyGatewaySignature(body, ts, null, SECRET, NOW)).toBe(false);
    expect(verifyGatewaySignature(body, ts, sign(body, ts), "", NOW)).toBe(false);
  });
  it("respinge un timestamp mai vechi de 5 minute, chiar semnat corect", () => {
    const old = String(Math.floor((NOW - 5 * 60_000 - 1000) / 1000));
    expect(verifyGatewaySignature(body, old, sign(body, old), SECRET, NOW)).toBe(false);
    const fresh = String(Math.floor((NOW - 4 * 60_000) / 1000));
    expect(verifyGatewaySignature(body, fresh, sign(body, fresh), SECRET, NOW)).toBe(true);
  });
});

describe("maparea evenimentelor", () => {
  const patch = (event: string, data?: Record<string, unknown>) => {
    const a = mapGatewayEvent(ev(event, data), NOW_ISO);
    return a?.kind === "connection" ? a.patch : null;
  };
  const rpc = (event: string, data?: Record<string, unknown>) => {
    const a = mapGatewayEvent(ev(event, data), NOW_ISO);
    return a?.kind === "rpc" ? a : null;
  };

  it("session.qr → pending_qr, fără a păstra codul QR", () => {
    const p = patch("session.qr", { qr: "SECRET-QR-CONTENT" });
    expect(p).toEqual({ status: "pending_qr", updated_at: NOW_ISO });
    expect(JSON.stringify(p)).not.toContain("SECRET-QR-CONTENT");
  });
  it("session.connected → connected, cu numărul și numele", () => {
    expect(patch("session.connected", { phone: "40722111222", name: "Agent Test" })).toEqual({
      status: "connected", display_phone_number: "+40722111222", display_name: "Agent Test", connected_at: NOW_ISO,
      disconnected_at: null, last_error: null, last_error_at: null, updated_at: NOW_ISO,
    });
  });
  it("session.disconnected → reconnecting, sau disconnected când e final", () => {
    expect(patch("session.disconnected")).toMatchObject({ status: "reconnecting" });
    expect(patch("session.disconnected", { final: false })).toMatchObject({ status: "reconnecting" });
    expect(patch("session.disconnected", { final: true })).toMatchObject({ status: "disconnected", disconnected_at: NOW_ISO });
  });
  it("session.logged_out → logged_out, cu mesajul pentru agent", () => {
    expect(patch("session.logged_out")).toEqual({
      status: "logged_out", disconnected_at: NOW_ISO, last_error: GATEWAY_LOGGED_OUT_MESSAGE, last_error_at: NOW_ISO, updated_at: NOW_ISO,
    });
    expect(GATEWAY_LOGGED_OUT_MESSAGE).toBe("Telefonul a fost deconectat sau numărul a fost restricționat");
  });
  it("session.qr_expired → disconnected", () => {
    expect(patch("session.qr_expired")).toEqual({ status: "disconnected", updated_at: NOW_ISO });
  });
  it("session.risk → avertisment doar la high sau critical", () => {
    for (const risk of ["high", "critical"]) {
      expect(patch("session.risk", { risk })).toEqual({ last_error: GATEWAY_RISK_MESSAGE, last_error_at: NOW_ISO, updated_at: NOW_ISO });
    }
    expect(GATEWAY_RISK_MESSAGE).toBe("Risc ridicat de blocare — redu numărul de mesaje");
    expect(mapGatewayEvent(ev("session.risk", { risk: "low" }), NOW_ISO)).toBeNull();
    expect(mapGatewayEvent(ev("session.risk", { risk: "medium" }), NOW_ISO)).toBeNull();
  });
  it("message.received → mesaj primit sau trimis de pe telefon", () => {
    const data = { messageId: "WA1", fromMe: false, phone: "40722111222", pushName: "Client", type: "text", text: "Bună", timestamp: 1796540400 };
    expect(rpc("message.received", data)).toEqual({
      kind: "rpc", name: "whatsapp_gateway_store_message",
      args: { _session_id: "sess-1", _wa_message_id: "WA1", _from_me: false, _customer_phone: "+40722111222", _customer_name: "Client",
        _message_type: "text", _body: "Bună", _payload: data, _wa_timestamp: new Date(1796540400 * 1000).toISOString() },
    });
    expect(rpc("message.received", { ...data, fromMe: true })?.args).toMatchObject({ _from_me: true });
    expect(mapGatewayEvent(ev("message.received", { phone: "40722111222" }), NOW_ISO)).toBeNull();
  });
  it("message.sent → id-ul real înlocuiește pe cel provizoriu", () => {
    expect(rpc("message.sent", { clientMessageId: "c-1", messageId: "WA2", timestamp: 1796540460 })).toEqual({
      kind: "rpc", name: "whatsapp_gateway_mark_sent",
      args: { _session_id: "sess-1", _client_message_id: "c-1", _wa_message_id: "WA2", _at: new Date(1796540460 * 1000).toISOString() },
    });
  });
  it("message.failed → eșec cu eroare și detaliu", () => {
    expect(rpc("message.failed", { clientMessageId: "c-1", error: "not_on_whatsapp", detail: "Numărul nu are WhatsApp" })).toEqual({
      kind: "rpc", name: "whatsapp_gateway_mark_failed",
      args: { _session_id: "sess-1", _client_message_id: "c-1", _at: NOW_ISO, _errors: { error: "not_on_whatsapp", detail: "Numărul nu are WhatsApp" } },
    });
  });
  it("message.status → delivered și read; alte stări se ignoră", () => {
    expect(rpc("message.status", { messageId: "WA2", status: "delivered" })?.args).toMatchObject({ _wa_message_id: "WA2", _status: "delivered" });
    expect(rpc("message.status", { messageId: "WA2", status: "read" })?.args).toMatchObject({ _status: "read" });
    expect(mapGatewayEvent(ev("message.status", { messageId: "WA2", status: "played" }), NOW_ISO)).toBeNull();
  });
  it("evenimentele necunoscute se ignoră", () => {
    expect(mapGatewayEvent(ev("session.something"), NOW_ISO)).toBeNull();
  });
});

describe("webhook-ul gateway-ului", () => {
  const post = (body: string, headers: Record<string, string>) =>
    new Request("https://x.test/api/public/wa-gateway/webhook", { method: "POST", body, headers });
  const ts = String(Math.floor(NOW / 1000));
  function fakeDb(connection: { id: string } | null) {
    const calls: { op: string; table?: string; value?: unknown }[] = [];
    const db = {
      from: (table: string) => ({
        select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: connection, error: null }) }) }) }),
        update: (value: unknown) => ({ eq: async () => (calls.push({ op: "update", table, value }), { error: null }) }),
      }),
      rpc: async (name: string, value: unknown) => (calls.push({ op: name, value }), { error: null }),
    };
    return { calls, deps: { secret: SECRET, getDb: async () => db, now: () => NOW } };
  }

  it("401 la semnătură greșită sau timestamp expirat, fără nicio scriere", async () => {
    const body = JSON.stringify(ev("session.connected", { phone: "40722111222" }));
    const { calls, deps } = fakeDb({ id: "conn-1" });
    const getDb = vi.fn(deps.getDb);
    const bad = await handleGatewayWebhookPost(post(body, { "x-habitoo-timestamp": ts, "x-habitoo-signature": sign(body, ts, "greșit") }), { ...deps, getDb });
    expect(bad.status).toBe(401);
    const old = String(Math.floor(NOW / 1000) - 301);
    const stale = await handleGatewayWebhookPost(post(body, { "x-habitoo-timestamp": old, "x-habitoo-signature": sign(body, old) }), { ...deps, getDb });
    expect(stale.status).toBe(401);
    expect(getDb).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });
  it("503 fără secret configurat", async () => {
    const res = await handleGatewayWebhookPost(post("{}", {}), { secret: null, getDb: async () => ({}) });
    expect(res.status).toBe(503);
  });
  it("sesiune necunoscută → 200, ignorat", async () => {
    const body = JSON.stringify(ev("session.connected", { phone: "40722111222" }));
    const { calls, deps } = fakeDb(null);
    const res = await handleGatewayWebhookPost(post(body, { "x-habitoo-timestamp": ts, "x-habitoo-signature": sign(body, ts) }), deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, ignored: true });
    expect(calls).toEqual([]);
  });
  it("eveniment valid → scrie pe conexiunea sesiunii și răspunde 200", async () => {
    const body = JSON.stringify(ev("session.qr", { qr: "SECRET-QR-CONTENT" }));
    const { calls, deps } = fakeDb({ id: "conn-1" });
    const res = await handleGatewayWebhookPost(post(body, { "x-habitoo-timestamp": ts, "x-habitoo-signature": sign(body, ts) }), deps);
    expect(res.status).toBe(200);
    expect(calls).toEqual([{ op: "update", table: "whatsapp_connections", value: { status: "pending_qr", updated_at: NOW_ISO } }]);
    expect(JSON.stringify(calls)).not.toContain("SECRET-QR-CONTENT");
  });
});

describe("clientul gateway-ului", () => {
  const env = { WA_GATEWAY_URL: "https://gw.test/wa/", WA_GATEWAY_SECRET: "gw-secret", PORTAL_RELAY_KEY: "relay-key" };
  const ok = (status = 200, body: unknown = { ok: true }) =>
    vi.fn<typeof fetch>(async () => new Response(status === 202 ? null : JSON.stringify(body), { status }));

  it("fiecare cerere trimite ambele antete și folosește ruta corectă", async () => {
    const f = ok();
    await startSession("abc", { fetch: f, env });
    await getSession("abc", { fetch: f, env });
    await deleteSession("abc", { fetch: f, env });
    const seen = f.mock.calls.map(([url, init]) => `${init?.method} ${String(url)}`);
    expect(seen).toEqual(["POST https://gw.test/wa/sessions/abc/start", "GET https://gw.test/wa/sessions/abc", "DELETE https://gw.test/wa/sessions/abc"]);
    for (const [, init] of f.mock.calls) {
      const h = new Headers(init?.headers);
      expect(h.get("authorization")).toBe("Bearer gw-secret");
      expect(h.get("x-relay-key")).toBe("relay-key");
      expect(init?.signal).toBeInstanceOf(AbortSignal);
    }
  });
  it("sendText trimite {to,text,clientMessageId} și acceptă 202 fără corp", async () => {
    const f = ok(202);
    const res = await sendText("abc", "+40722111222", "Bună ziua", "c-1", { fetch: f, env });
    expect(res).toEqual({ ok: true, status: 202, data: null });
    const [url, init] = f.mock.calls[0]!;
    expect(String(url)).toBe("https://gw.test/wa/sessions/abc/messages");
    expect(JSON.parse(String(init?.body))).toEqual({ to: "+40722111222", text: "Bună ziua", clientMessageId: "c-1" });
  });
  it("fără secrete nu pleacă nicio cerere", async () => {
    const f = ok();
    expect(await startSession("abc", { fetch: f, env: { WA_GATEWAY_URL: "https://gw.test" } })).toEqual({ ok: false, status: null, error: "not_configured" });
    expect(f).not.toHaveBeenCalled();
  });
  it("eroarea HTTP și timeout-ul nu expun chei sau adresa", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await getSession("abc", { fetch: ok(500), env })).toEqual({ ok: false, status: 500, error: "http" });
    const slow = vi.fn<typeof fetch>((_u, init) => new Promise((_r, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason))));
    expect(await getSession("abc", { fetch: slow, env, timeoutMs: 20 })).toEqual({ ok: false, status: null, error: "timeout" });
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain("gw-secret");
    expect(logged).not.toContain("relay-key");
    expect(logged).not.toContain("gw.test");
    warn.mockRestore();
  });
});
