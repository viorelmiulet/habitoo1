import { describe, expect, it, vi } from "vitest";
import { WhatsappSendError, loadWhatsappConversation, sendWhatsappTemplate, sendWhatsappText } from "./messaging.server";
import {
  WHATSAPP_GATEWAY_LIMITS,
  WHATSAPP_GATEWAY_NOT_CONNECTED_MESSAGE,
  WHATSAPP_GATEWAY_SEND_FAILED_MESSAGE,
  WHATSAPP_GATEWAY_TEMPLATES_MESSAGE,
  WHATSAPP_GATEWAY_TIMEOUT_MESSAGE,
  formatWhatsappWait,
  whatsappGatewayFailureMessage,
  whatsappGatewayRateMessage,
} from "./gateway-limits";
import { WHATSAPP_WINDOW_EXPIRED_MESSAGE } from "./templates";

type Row = Record<string, unknown>;
const NOW = Date.parse("2026-12-06T21:00:00Z");
const env = { WA_GATEWAY_URL: "https://gw.secret-host.test", WA_GATEWAY_SECRET: "gw-secret", PORTAL_RELAY_KEY: "relay-key" };
const gwConn = (over: Row = {}): Row => ({ id: "conn-gw", user_id: "agent-a", organization_id: "org", provider: "web_gateway", status: "connected", gateway_session_id: "conn-gw", ...over });
const cloudConn: Row = { id: "conn-c", user_id: "agent-a", organization_id: "org", provider: "cloud_api", status: "connected", waba_id: "111222333", phone_number_id: "999888777", business_token_enc: "enc" };

function fakeDb(tables: Record<string, Row[]>, queue: Row = { result: "queued", id: "msg-1", session_id: "conn-gw" }) {
  const rpc = vi.fn(async (name: string, _args: Row) => ({ data: name === "whatsapp_gateway_queue_text" ? queue : name === "whatsapp_record_outbound" ? "msg-cloud" : "applied", error: null }));
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
      neq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] !== v)), q),
      or: () => q,
      order: () => q,
      limit: () => q,
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (resolve: (v: { data: Row[]; error: null }) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve),
    };
    return q;
  };
  return { from, rpc };
}

function deps(impl: () => Promise<Response> = async () => new Response(null, { status: 202 })) {
  const fetchMock = vi.fn<typeof fetch>(impl);
  return { fetchMock, deps: { fetch: fetchMock, decrypt: () => "TOKEN-A", now: () => NOW, newId: () => "cid-1", gateway: { fetch: fetchMock, env } } };
}
const input = { userId: "agent-a", phone: "0722 111 222", text: "Bună ziua!" };
const rpcNames = (db: ReturnType<typeof fakeDb>) => db.rpc.mock.calls.map(([n]) => n);

describe("alegerea rutei după provider", () => {
  it("web_gateway: pleacă prin gateway, fără fereastra de 24 de ore și fără token Meta", async () => {
    const db = fakeDb({ whatsapp_connections: [gwConn()], whatsapp_messages: [] }); // niciun mesaj primit vreodată
    const d = deps();
    const out = await sendWhatsappText(db, input, d.deps);
    expect(out).toEqual({ id: "msg-1", waMessageId: "cid-1" });
    expect(d.fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = d.fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("https://gw.secret-host.test/sessions/conn-gw/messages");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer gw-secret");
    expect(JSON.parse(String(init?.body))).toEqual({ to: "40722111222", text: "Bună ziua!", clientMessageId: "cid-1" });
    expect(rpcNames(db)).toEqual(["whatsapp_gateway_queue_text"]);
  });

  it("cloud_api: ruta oficială rămâne neschimbată, cu regula ferestrei", async () => {
    const db = fakeDb({ whatsapp_connections: [cloudConn], whatsapp_messages: [] });
    const d = deps();
    await expect(sendWhatsappText(db, input, d.deps)).rejects.toMatchObject({ kind: "window_expired", message: WHATSAPP_WINDOW_EXPIRED_MESSAGE });
    expect(d.fetchMock).not.toHaveBeenCalled();
    expect(db.rpc).not.toHaveBeenCalled();
  });
});

describe("trimiterea prin gateway", () => {
  it("înscrie întâi rândul pending cu client_message_id, numărul normalizat și limitele, apoi apelează gateway-ul", async () => {
    const db = fakeDb({ whatsapp_connections: [gwConn()] });
    const order: string[] = [];
    db.rpc.mockImplementationOnce(async () => (order.push("queue"), { data: { result: "queued", id: "msg-1", session_id: "conn-gw" }, error: null }));
    const d = deps(async () => (order.push("gateway"), new Response(null, { status: 202 })));
    await sendWhatsappText(db, input, d.deps);
    expect(order).toEqual(["queue", "gateway"]);
    expect(db.rpc).toHaveBeenCalledWith("whatsapp_gateway_queue_text", {
      _user: "agent-a", _client_message_id: "cid-1", _customer_phone: "+40722111222", _body: "Bună ziua!",
      _min_interval_seconds: 5, _max_per_hour: 30, _max_new_per_day: 20,
    });
  });

  it("202: rândul rămâne pending, fără altă scriere", async () => {
    const db = fakeDb({ whatsapp_connections: [gwConn()] });
    await sendWhatsappText(db, input, deps().deps);
    expect(rpcNames(db)).toEqual(["whatsapp_gateway_queue_text"]);
  });

  it("eșec HTTP: rândul devine failed, iar agentul nu vede adresa gateway-ului sau chei", async () => {
    const db = fakeDb({ whatsapp_connections: [gwConn()] });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const d = deps(async () => new Response(JSON.stringify({ error: "boom at https://gw.secret-host.test gw-secret" }), { status: 500 }));
    const err = await sendWhatsappText(db, input, d.deps).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(WhatsappSendError);
    expect(err).toMatchObject({ kind: "gateway", message: WHATSAPP_GATEWAY_SEND_FAILED_MESSAGE });
    expect(db.rpc).toHaveBeenLastCalledWith("whatsapp_gateway_mark_failed", {
      _session_id: "conn-gw", _client_message_id: "cid-1", _at: new Date(NOW).toISOString(), _errors: { error: "http", detail: "http_500" },
    });
    const exposed = JSON.stringify([String((err as Error).message), db.rpc.mock.calls, warn.mock.calls]);
    for (const secret of ["secret-host", "gw-secret", "relay-key", "boom"]) expect(exposed).not.toContain(secret);
    warn.mockRestore();
  });

  it("timeout: failed, mesaj de incertitudine și nicio reîncercare", async () => {
    const db = fakeDb({ whatsapp_connections: [gwConn()] });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const d = deps(async () => { throw Object.assign(new Error("timed out"), { name: "TimeoutError" }); });
    await expect(sendWhatsappText(db, input, d.deps)).rejects.toMatchObject({ kind: "gateway", message: WHATSAPP_GATEWAY_TIMEOUT_MESSAGE });
    expect(WHATSAPP_GATEWAY_TIMEOUT_MESSAGE).toBe("Nu știm sigur dacă mesajul a plecat. Verifică pe telefon înainte de a retrimite.");
    expect(d.fetchMock).toHaveBeenCalledTimes(1);
    expect(db.rpc).toHaveBeenLastCalledWith("whatsapp_gateway_mark_failed", expect.objectContaining({ _errors: { error: "timeout", detail: null } }));
    warn.mockRestore();
  });

  it("rețea căzută sau gateway neconfigurat: failed, fără reîncercare", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const db = fakeDb({ whatsapp_connections: [gwConn()] });
    const d = deps(async () => { throw new TypeError("fetch failed"); });
    await expect(sendWhatsappText(db, input, d.deps)).rejects.toMatchObject({ message: WHATSAPP_GATEWAY_SEND_FAILED_MESSAGE });
    expect(d.fetchMock).toHaveBeenCalledTimes(1);
    const db2 = fakeDb({ whatsapp_connections: [gwConn()] });
    const d2 = deps();
    await expect(sendWhatsappText(db2, input, { ...d2.deps, gateway: { fetch: d2.fetchMock, env: {} } })).rejects.toMatchObject({ message: WHATSAPP_GATEWAY_SEND_FAILED_MESSAGE });
    expect(d2.fetchMock).not.toHaveBeenCalled();
    expect(db2.rpc).toHaveBeenLastCalledWith("whatsapp_gateway_mark_failed", expect.objectContaining({ _errors: { error: "not_configured", detail: null } }));
    warn.mockRestore();
  });

  it("status neconectat: refuz înainte de orice scriere sau apel", async () => {
    for (const status of ["reconnecting", "logged_out", "pending_qr", "disconnected"]) {
      const db = fakeDb({ whatsapp_connections: [gwConn({ status })] });
      const d = deps();
      await expect(sendWhatsappText(db, input, d.deps)).rejects.toMatchObject({ kind: "not_connected", message: WHATSAPP_GATEWAY_NOT_CONNECTED_MESSAGE });
      expect(db.rpc).not.toHaveBeenCalled();
      expect(d.fetchMock).not.toHaveBeenCalled();
    }
    expect(WHATSAPP_GATEWAY_NOT_CONNECTED_MESSAGE).toBe("WhatsApp nu este conectat. Reconectează din Setări → Integrări.");
  });

  it("limită depășită: nu trimite și spune cât mai e de așteptat", async () => {
    const cases = [
      [{ rule: "interval", wait_seconds: 3 }, "Trimiți prea repede. Mai așteaptă 3 secunde înainte de următorul mesaj."],
      [{ rule: "hour", wait_seconds: 1500 }, "Ai atins limita de 30 de mesaje pe oră. Poți trimite din nou peste 25 de minute."],
      [{ rule: "new_conversations", wait_seconds: 7300 }, "Ai atins limita de 20 de conversații noi pe zi. Poți scrie unui număr nou peste 3 ore."],
    ] as const;
    for (const [reply, message] of cases) {
      const db = fakeDb({ whatsapp_connections: [gwConn()] }, { result: "rate", ...reply });
      const d = deps();
      await expect(sendWhatsappText(db, input, d.deps)).rejects.toMatchObject({ kind: "rate_limited", message });
      expect(d.fetchMock).not.toHaveBeenCalled();
    }
  });

  it("limitele stau într-un singur loc", () => {
    expect(WHATSAPP_GATEWAY_LIMITS).toEqual({ minIntervalSeconds: 5, maxPerHour: 30, maxNewConversationsPerDay: 20 });
    expect([1, 2, 45, 60, 61, 3600, 3601].map(formatWhatsappWait)).toEqual(["o secundă", "2 secunde", "45 de secunde", "un minut", "2 minute", "o oră", "2 ore"]);
    expect(whatsappGatewayRateMessage("interval", 1)).toContain("o secundă");
  });
});

describe("șabloanele", () => {
  it("pe web_gateway nu se trimit: mesaj clar, fără apeluri", async () => {
    const db = fakeDb({ whatsapp_connections: [gwConn()] });
    const d = deps();
    await expect(sendWhatsappTemplate(db, { userId: "agent-a", phone: "0722111222", templateId: "t1", variables: [] }, d.deps)).rejects.toMatchObject({
      kind: "templates_unavailable", message: WHATSAPP_GATEWAY_TEMPLATES_MESSAGE,
    });
    expect(WHATSAPP_GATEWAY_TEMPLATES_MESSAGE).toBe("Șabloanele sunt disponibile doar pentru conectarea oficială (Meta).");
    expect(d.fetchMock).not.toHaveBeenCalled();
    expect(db.rpc).not.toHaveBeenCalled();
  });
});

describe("conversația", () => {
  const at = "2026-12-06T20:59:00Z";
  const row = (over: Row): Row => ({ user_id: "agent-a", direction: "outbound", origin: "app", body: "x", message_type: "text", template_name: null, status: "sent", status_errors: null, wa_timestamp: at, sent_at: null, created_at: at, customer_phone: "+40722111222", ...over });

  it("include mesajele pending scrise în Habitoo și păstrează filtrul pentru stările fără conținut", async () => {
    const db = fakeDb({
      whatsapp_connections: [gwConn()],
      contacts: [{ id: "c1", phone: "0722111222", whatsapp: null }],
      whatsapp_messages: [
        row({ id: "m-pending", status: "pending", body: "Se trimite acum" }),
        row({ id: "m-status-only", origin: "pending", status: "unknown", body: null }),
        row({ id: "m-failed", status: "failed", status_errors: { error: "timeout", detail: null } }),
      ],
    });
    const view = await loadWhatsappConversation(db, "agent-a", { contactId: "c1" });
    expect(view.provider).toBe("web_gateway");
    expect(view.connected).toBe(true);
    expect(view.messages.map((m) => m.id).sort()).toEqual(["m-failed", "m-pending"]);
    expect(view.messages.find((m) => m.id === "m-pending")).toMatchObject({ status: "pending", body: "Se trimite acum", error: null });
    expect(view.messages.find((m) => m.id === "m-failed")?.error).toBe(WHATSAPP_GATEWAY_TIMEOUT_MESSAGE);
  });

  it("eroarea unui mesaj eșuat nu arată detaliile gateway-ului", () => {
    expect(whatsappGatewayFailureMessage({ error: "socket closed", detail: "https://gw.secret-host.test" })).toBe(WHATSAPP_GATEWAY_SEND_FAILED_MESSAGE);
    expect(whatsappGatewayFailureMessage([{ code: 131047 }])).toBeNull();
  });
});
