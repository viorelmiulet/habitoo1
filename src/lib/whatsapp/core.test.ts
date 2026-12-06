import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { parseWhatsappWebhook, toE164, verifyHubSignature, verifyWebhookChallenge } from "./core";
import { connectWhatsapp, handleWhatsappWebhookPost, whatsappConfig } from "./whatsapp.server";
import { echoPayload, inboundPayload, statusPayload } from "./test-fixtures";

const SECRET = "app-secret-de-test";
const sign = (body: string, secret = SECRET) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

describe("verificarea webhook-ului (GET)", () => {
  const q = (o: Record<string, string>) => new URLSearchParams(o);
  it("întoarce challenge-ul doar cu tokenul corect", () => {
    expect(verifyWebhookChallenge(q({ "hub.mode": "subscribe", "hub.verify_token": "tok", "hub.challenge": "12345" }), "tok")).toBe("12345");
    expect(verifyWebhookChallenge(q({ "hub.mode": "subscribe", "hub.verify_token": "gresit", "hub.challenge": "12345" }), "tok")).toBeNull();
    expect(verifyWebhookChallenge(q({ "hub.mode": "altceva", "hub.verify_token": "tok", "hub.challenge": "12345" }), "tok")).toBeNull();
    expect(verifyWebhookChallenge(q({ "hub.mode": "subscribe", "hub.verify_token": "", "hub.challenge": "1" }), "")).toBeNull();
    expect(verifyWebhookChallenge(q({ "hub.mode": "subscribe", "hub.verify_token": "tok", "hub.challenge": "1" }), undefined)).toBeNull();
  });
});

describe("semnătura X-Hub-Signature-256", () => {
  const body = JSON.stringify(inboundPayload);
  it("acceptă doar semnătura făcută cu App Secret peste corpul brut", () => {
    expect(verifyHubSignature(body, sign(body), SECRET)).toBe(true);
    expect(verifyHubSignature(body, sign(body, "alt-secret"), SECRET)).toBe(false);
    expect(verifyHubSignature(`${body} `, sign(body), SECRET)).toBe(false);
    expect(verifyHubSignature(body, null, SECRET)).toBe(false);
    expect(verifyHubSignature(body, "sha1=abc", SECRET)).toBe(false);
    expect(verifyHubSignature(body, sign(body), "")).toBe(false);
  });

  const req = (raw: string, signature?: string) =>
    new Request("https://crm.habitoo.ro/api/public/whatsapp/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", ...(signature ? { "x-hub-signature-256": signature } : {}) },
      body: raw,
    });

  it("respinge cu 401 fără să atingă baza de date", async () => {
    const getDb = vi.fn();
    const after = vi.fn();
    const res = await handleWhatsappWebhookPost(req(body, sign(body, "fals")), { appSecret: SECRET, getDb, after });
    expect(res.status).toBe(401);
    expect((await handleWhatsappWebhookPost(req(body), { appSecret: SECRET, getDb, after })).status).toBe(401);
    expect(getDb).not.toHaveBeenCalled();
    expect(after).not.toHaveBeenCalled();
  });

  it("fără App Secret răspunde 503, nu eroare", async () => {
    const res = await handleWhatsappWebhookPost(req(body, sign(body)), { appSecret: null, getDb: vi.fn(), after: vi.fn() });
    expect(res.status).toBe(503);
  });

  it("salvează notificarea, răspunde 200 și lasă procesarea pentru după răspuns", async () => {
    const inserted: unknown[] = [];
    const db = {
      from: () => ({
        insert: (row: unknown) => {
          inserted.push(row);
          return { select: () => ({ single: async () => ({ data: { id: "ev1", payload: inboundPayload, attempts: 0 }, error: null }) }) };
        },
      }),
      rpc: vi.fn(),
    };
    const after = vi.fn();
    const res = await handleWhatsappWebhookPost(req(body, sign(body)), { appSecret: SECRET, getDb: async () => db, after });
    expect(res.status).toBe(200);
    expect(inserted).toHaveLength(1);
    expect(after).toHaveBeenCalledTimes(1);
    expect(db.rpc).not.toHaveBeenCalled(); // procesarea nu a rulat înainte de răspuns
  });

  it("eșecul salvării întoarce 500, ca Meta să retrimită", async () => {
    const db = { from: () => ({ insert: () => ({ select: () => ({ single: async () => ({ data: null, error: { code: "57014" } }) }) }) }) };
    const after = vi.fn();
    const res = await handleWhatsappWebhookPost(req(body, sign(body)), { appSecret: SECRET, getDb: async () => db, after });
    expect(res.status).toBe(500);
    expect(after).not.toHaveBeenCalled();
  });
});

describe("interpretarea notificărilor", () => {
  it("mesaj primit, ecou și stare", () => {
    expect(parseWhatsappWebhook(inboundPayload)).toMatchObject([
      { kind: "message", direction: "inbound", phoneNumberId: "PHONE1", waMessageId: "wamid.IN1", customerPhone: "+40722111222", customerName: "Client Test", body: "Bună ziua, mai este disponibil?" },
    ]);
    expect(parseWhatsappWebhook(echoPayload)).toMatchObject([
      { kind: "message", direction: "outbound", waMessageId: "wamid.OUT1", customerPhone: "+40722111222", body: "Da, este disponibil." },
    ]);
    expect(parseWhatsappWebhook(statusPayload("delivered", "1796540500"))).toMatchObject([
      { kind: "status", status: "delivered", waMessageId: "wamid.OUT1", recipientPhone: "+40722111222" },
    ]);
    expect(parseWhatsappWebhook({ object: "page", entry: [] })).toEqual([]);
  });
  it("normalizează numărul la E.164", () => {
    expect(toE164("40722111222")).toBe("+40722111222");
    expect(toE164("+40 722 111 222")).toBe("+40722111222");
    expect(toE164("12")).toBeNull();
  });
});

describe("configurarea", () => {
  it("lipsa oricărui secret înseamnă „neconfigurat”", () => {
    const full = { META_APP_SECRET: "s", WHATSAPP_ES_CONFIG_ID: "c", WHATSAPP_WEBHOOK_VERIFY_TOKEN: "t" };
    expect(whatsappConfig(full)).toMatchObject({ appId: "1074962072209272", configId: "c" });
    for (const value of ["999", "", " 1074962072209272 ", "1074962072209272"]) {
      expect(whatsappConfig({ ...full, META_APP_ID: value })?.appId).toBe("1074962072209272");
    }
    for (const k of Object.keys(full)) expect(whatsappConfig({ ...full, [k]: undefined })).toBeNull();
  });
});

describe("conectarea", () => {
  const cfg = { appId: "1", appSecret: "s", configId: "c", verifyToken: "t" };
  const input = { userId: "u1", organizationId: "o1", code: "cod", wabaId: "11111", phoneNumberId: "22222" };
  const fetchFor = (phones: { id: string }[], subscribed = true) =>
    vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("/oauth/access_token")) return Response.json({ access_token: "TOKEN-DE-BUSINESS" });
      if (u.includes("/phone_numbers")) return Response.json({ data: phones.map((p) => ({ ...p, display_phone_number: "+40 722 111 222", verified_name: "Agenția Test" })) });
      if (u.includes("/subscribed_apps")) return Response.json({ success: subscribed });
      return new Response("{}", { status: 404 });
    }) as unknown as typeof fetch;
  const fakeDb = () => {
    const upserts: Record<string, unknown>[] = [];
    const chain = { select: () => chain, eq: () => chain, neq: () => chain, maybeSingle: async () => ({ data: null }) };
    return { upserts, db: { from: () => ({ ...chain, upsert: async (row: Record<string, unknown>) => { upserts.push(row); return { error: null }; }, update: () => chain }) } };
  };

  it("refuză un număr pe care tokenul obținut nu îl vede și nu salvează nimic", async () => {
    const { db, upserts } = fakeDb();
    await expect(connectWhatsapp(db, input, cfg, fetchFor([{ id: "99999" }]), (s) => `enc(${s})`)).rejects.toMatchObject({ code: "phone_mismatch" });
    expect(upserts).toHaveLength(0);
  });

  it("salvează tokenul doar criptat, apoi abonează aplicația la webhook-uri", async () => {
    const { db, upserts } = fakeDb();
    const f = fetchFor([{ id: "22222" }]);
    const out = await connectWhatsapp(db, input, cfg, f, (s) => `enc(${s})`);
    expect(out).toEqual({ displayPhoneNumber: "+40 722 111 222", displayName: "Agenția Test" });
    expect(upserts[0]).toMatchObject({ user_id: "u1", organization_id: "o1", waba_id: "11111", phone_number_id: "22222", status: "connected", business_token_enc: "enc(TOKEN-DE-BUSINESS)" });
    expect(JSON.stringify(upserts[0])).not.toContain('"TOKEN-DE-BUSINESS"');
    const calls = vi.mocked(f).mock.calls;
    expect(calls.some(([u, init]) => String(u).endsWith("/11111/subscribed_apps") && (init as RequestInit).method === "POST")).toBe(true);
  });

  it("abonarea eșuată lasă conexiunea în stare de eroare", async () => {
    const { db } = fakeDb();
    await expect(connectWhatsapp(db, input, cfg, fetchFor([{ id: "22222" }], false), (s) => `enc(${s})`)).rejects.toMatchObject({ code: "subscribe_failed" });
  });
});
