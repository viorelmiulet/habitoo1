import { describe, expect, it, vi } from "vitest";
import { GatewayConnectError, connectGateway, disconnectGateway, gatewayStatus } from "./gateway-connect.server";
import { shouldPollWhatsappGateway, shouldShowWhatsappPrompt } from "./messages";

type Row = Record<string, unknown>;
const env = { WA_GATEWAY_URL: "https://gw.test", WA_GATEWAY_SECRET: "gw-secret", PORTAL_RELAY_KEY: "relay-key" };
const NOW = new Date("2026-12-06T20:30:00Z");

/** Tabel `whatsapp_connections` în memorie: filtre `eq`/`neq`, insert și update reale. */
function fakeDb(rows: Row[]) {
  const from = (_table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let patch: Row | null = null;
    const match = () => rows.filter((r) => filters.every((f) => f(r)));
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      neq: (c: string, v: unknown) => (filters.push((r) => r[c] !== v), q),
      limit: () => q,
      maybeSingle: async () => ({ data: match()[0] ?? null, error: null }),
      insert: async (row: Row) => (rows.push({ ...row }), { error: null }),
      update: (p: Row) => ((patch = p), q),
      then: (resolve: (v: { data: Row[]; error: null }) => unknown) => {
        const hit = match();
        if (patch) for (const r of hit) Object.assign(r, patch);
        return Promise.resolve({ data: hit, error: null }).then(resolve);
      },
    };
    return q;
  };
  return { from, rows };
}

function gateway(reply: (method: string, path: string) => { status: number; body?: unknown }) {
  const f = vi.fn<typeof fetch>(async (url, init) => {
    const r = reply(String(init?.method), new URL(String(url)).pathname);
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status });
  });
  return { f, deps: { fetch: f, env, now: () => NOW, newId: () => "conn-new" } };
}
const calls = (f: ReturnType<typeof gateway>["f"]) => f.mock.calls.map(([url, init]) => `${init?.method} ${new URL(String(url)).pathname}`);

const gatewayRow = (over: Row = {}): Row => ({
  id: "conn-a", user_id: "agent-a", organization_id: "org", provider: "web_gateway", gateway_session_id: "conn-a",
  status: "pending_qr", display_phone_number: null, waba_id: null, phone_number_id: null, business_token_enc: null, ...over,
});

describe("connectWhatsappGateway", () => {
  it("fără conexiune: creează rândul web_gateway în pending_qr, cu sesiunea = id-ul rândului, apoi pornește sesiunea", async () => {
    const db = fakeDb([]);
    const g = gateway(() => ({ status: 200, body: { status: "connecting" } }));
    const out = await connectGateway(db, { userId: "agent-a", organizationId: "org" }, g.deps);
    expect(out).toEqual({ status: "pending_qr", replacedOfficial: false });
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({
      id: "conn-new", user_id: "agent-a", organization_id: "org", provider: "web_gateway", gateway_session_id: "conn-new",
      status: "pending_qr", waba_id: null, phone_number_id: null, business_token_enc: null,
    });
    expect(calls(g.f)).toEqual(["POST /sessions/conn-new/start"]);
    expect(g.f.mock.calls[0]![1]?.body).toBeUndefined();
  });

  it("cu pairingPhone: numărul ajunge în corpul cererii de pornire, doar cifre", async () => {
    const db = fakeDb([]);
    const g = gateway(() => ({ status: 200, body: {} }));
    await connectGateway(db, { userId: "agent-a", organizationId: "org", pairingPhone: "0722 111 222" }, g.deps);
    expect(JSON.parse(String(g.f.mock.calls[0]![1]?.body))).toEqual({ pairingPhone: "40722111222" });
  });

  it("număr greșit: refuzat înainte de orice scriere sau apel", async () => {
    const db = fakeDb([]);
    const g = gateway(() => ({ status: 200 }));
    await expect(connectGateway(db, { userId: "agent-a", organizationId: "org", pairingPhone: "12" }, g.deps)).rejects.toMatchObject({ code: "phone" });
    expect(db.rows).toHaveLength(0);
    expect(g.f).not.toHaveBeenCalled();
  });

  it("conexiunea oficială e înlocuită în același rând: fără WABA, număr sau token", async () => {
    const db = fakeDb([
      { id: "conn-a", user_id: "agent-a", organization_id: "org", provider: "cloud_api", status: "connected", gateway_session_id: null,
        waba_id: null, phone_number_id: "999888777", business_token_enc: null, display_phone_number: "+40 311 000 000", display_name: "Agenția" },
      { id: "conn-b", user_id: "agent-b", organization_id: "org", provider: "cloud_api", status: "connected", gateway_session_id: null, phone_number_id: "111" },
    ]);
    const g = gateway(() => ({ status: 200, body: {} }));
    const out = await connectGateway(db, { userId: "agent-a", organizationId: "org" }, g.deps);
    expect(out.replacedOfficial).toBe(true);
    expect(db.rows).toHaveLength(2);
    expect(db.rows[0]).toMatchObject({
      id: "conn-a", provider: "web_gateway", gateway_session_id: "conn-a", status: "pending_qr",
      waba_id: null, phone_number_id: null, business_token_enc: null, display_phone_number: null, display_name: null,
    });
    // Conexiunea altui agent rămâne neatinsă.
    expect(db.rows[1]).toMatchObject({ id: "conn-b", provider: "cloud_api", status: "connected", phone_number_id: "111" });
    expect(calls(g.f)).toEqual(["POST /sessions/conn-a/start"]);
  });

  it("gateway-ul refuză pornirea: conexiunea rămâne deconectată și agentul primește eroare", async () => {
    const db = fakeDb([]);
    const g = gateway(() => ({ status: 500 }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(connectGateway(db, { userId: "agent-a", organizationId: "org" }, g.deps)).rejects.toBeInstanceOf(GatewayConnectError);
    expect(db.rows[0]).toMatchObject({ status: "disconnected", disconnected_at: NOW.toISOString() });
    warn.mockRestore();
  });

  it("fără secrete: neconfigurat, fără scrieri", async () => {
    const db = fakeDb([]);
    const g = gateway(() => ({ status: 200 }));
    await expect(connectGateway(db, { userId: "agent-a", organizationId: "org" }, { ...g.deps, env: {} })).rejects.toMatchObject({ code: "config" });
    expect(db.rows).toHaveLength(0);
  });
});

describe("getWhatsappGatewayStatus", () => {
  it("întoarce starea, codul QR, codul de asociere, numărul și riscul, fără să salveze codul", async () => {
    const db = fakeDb([gatewayRow()]);
    const before = JSON.stringify(db.rows);
    const g = gateway(() => ({ status: 200, body: { status: "qr", qr: "data:image/png;base64,AAAA", pairingCode: "ABCD1234", phone: null, risk: "low", secret: "x" } }));
    expect(await gatewayStatus(db, "agent-a", g.deps)).toEqual({ status: "qr", qr: "data:image/png;base64,AAAA", pairingCode: "ABCD1234", phone: null, risk: "low" });
    expect(calls(g.f)).toEqual(["GET /sessions/conn-a"]);
    expect(JSON.stringify(db.rows)).toBe(before);
  });

  it("un cod QR care nu e imagine data: este ignorat", async () => {
    const db = fakeDb([gatewayRow()]);
    const g = gateway(() => ({ status: 200, body: { status: "qr", qr: "https://evil.test/qr.png" } }));
    expect((await gatewayStatus(db, "agent-a", g.deps)).qr).toBeNull();
  });

  it("citește doar sesiunea apelantului; fără conexiune prin gateway nu pleacă nicio cerere", async () => {
    const db = fakeDb([gatewayRow(), { id: "conn-c", user_id: "agent-c", provider: "cloud_api", status: "connected", gateway_session_id: null }]);
    const g = gateway(() => ({ status: 200, body: { status: "qr" } }));
    expect((await gatewayStatus(db, "agent-b", g.deps)).status).toBe("none");
    expect((await gatewayStatus(db, "agent-c", g.deps)).status).toBe("none");
    expect(g.f).not.toHaveBeenCalled();
  });

  it("la connected marchează conexiunea conectată, cu numărul", async () => {
    const db = fakeDb([gatewayRow()]);
    const g = gateway(() => ({ status: 200, body: { status: "connected", phone: "+40722111222" } }));
    expect(await gatewayStatus(db, "agent-a", g.deps)).toMatchObject({ status: "connected", phone: "+40722111222", qr: null });
    expect(db.rows[0]).toMatchObject({ status: "connected", display_phone_number: "+40722111222", connected_at: NOW.toISOString() });
  });

  it("gateway-ul nu răspunde: unavailable, fără eroare", async () => {
    const db = fakeDb([gatewayRow()]);
    const g = gateway(() => ({ status: 502 }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await gatewayStatus(db, "agent-a", g.deps)).toEqual({ status: "unavailable", qr: null, pairingCode: null, phone: null, risk: null });
    warn.mockRestore();
  });
});

describe("disconnectWhatsappGateway", () => {
  it("șterge sesiunea, apoi marchează conexiunea deconectată", async () => {
    const db = fakeDb([gatewayRow({ status: "connected" })]);
    const g = gateway(() => ({ status: 200, body: {} }));
    expect(await disconnectGateway(db, "agent-a", g.deps)).toBe(true);
    expect(calls(g.f)).toEqual(["DELETE /sessions/conn-a"]);
    expect(db.rows[0]).toMatchObject({ status: "disconnected", disconnected_at: NOW.toISOString() });
  });

  it("dacă ștergerea eșuează, conexiunea rămâne cum era", async () => {
    const db = fakeDb([gatewayRow({ status: "connected" })]);
    const g = gateway(() => ({ status: 500 }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(disconnectGateway(db, "agent-a", g.deps)).rejects.toMatchObject({ code: "disconnect" });
    expect(db.rows[0]).toMatchObject({ status: "connected" });
    warn.mockRestore();
  });

  it("sesiune deja inexistentă (404): se închide local", async () => {
    const db = fakeDb([gatewayRow({ status: "connected" })]);
    const g = gateway(() => ({ status: 404 }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await disconnectGateway(db, "agent-a", g.deps)).toBe(true);
    expect(db.rows[0]).toMatchObject({ status: "disconnected" });
    warn.mockRestore();
  });

  it("nu atinge conexiunea oficială și nici pe a altui agent", async () => {
    const db = fakeDb([gatewayRow({ status: "connected" }), { id: "conn-c", user_id: "agent-c", provider: "cloud_api", status: "connected" }]);
    const g = gateway(() => ({ status: 200 }));
    expect(await disconnectGateway(db, "agent-c", g.deps)).toBe(false);
    expect(await disconnectGateway(db, "agent-b", g.deps)).toBe(false);
    expect(g.f).not.toHaveBeenCalled();
    expect(db.rows[0]).toMatchObject({ status: "connected" });
  });
});

describe("cardul și sugestia de pe Acasă", () => {
  it("interoghează gateway-ul doar cât starea e connecting sau qr", () => {
    expect(["connecting", "qr"].every(shouldPollWhatsappGateway)).toBe(true);
    expect(["connected", "qr_expired", "none", "unavailable", undefined].some(shouldPollWhatsappGateway)).toBe(false);
  });

  it("sugestia dispare când conexiunea prin cod QR e conectată, dar nu cât așteaptă codul", () => {
    const base = { configured: true, snoozedUntil: null, now: NOW };
    const connected = (status: string) => status === "connected";
    expect(shouldShowWhatsappPrompt({ ...base, connected: connected("connected") })).toBe(false);
    expect(shouldShowWhatsappPrompt({ ...base, connected: connected("pending_qr") })).toBe(true);
  });
});
