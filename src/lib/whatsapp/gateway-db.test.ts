import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { handleGatewayWebhookPost } from "./gateway-webhook.server";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG_A = id(1), AGENT_GW = id(10), AGENT_CLOUD = id(11);
const SECRET = "test-webhook-secret";
const JSONB = new Set(["_payload", "_errors"]);
let conn = "";

/** Client minim peste PGlite, cu aceleași apeluri pe care le face webhook-ul. */
const client = {
  rpc: async (name: string, args: Record<string, unknown>) => {
    try {
      const keys = Object.keys(args);
      const sql = `select ${name}(${keys.map((k, i) => `${k} => $${i + 1}${JSONB.has(k) ? "::jsonb" : ""}`).join(", ")}) r`;
      const r = await db.query<{ r: unknown }>(sql, keys.map((k) => (JSONB.has(k) ? (args[k] == null ? null : JSON.stringify(args[k])) : args[k])));
      return { data: r.rows[0]?.r ?? null, error: null };
    } catch (e) {
      return { data: null, error: { code: (e as { code?: string }).code ?? "XX000" } };
    }
  },
  from: (table: string) => ({
    select: (cols: string) => {
      const where: [string, unknown][] = [];
      const q = {
        eq: (c: string, v: unknown) => (where.push([c, v]), q),
        maybeSingle: async () => {
          const r = await db.query(`select ${cols} from ${table} where ${where.map(([c], i) => `${c} = $${i + 1}`).join(" and ")}`, where.map(([, v]) => v));
          return { data: r.rows[0] ?? null, error: null };
        },
      };
      return q;
    },
    update: (vals: Record<string, unknown>) => ({
      eq: async (col: string, v: unknown) => {
        const keys = Object.keys(vals);
        try {
          await db.query(`update ${table} set ${keys.map((k, i) => `${k} = $${i + 1}`).join(", ")} where ${col} = $${keys.length + 1}`, [...keys.map((k) => vals[k]), v]);
          return { error: null };
        } catch (e) {
          return { error: { code: (e as { code?: string }).code ?? "XX000" } };
        }
      },
    }),
  }),
};

async function send(event: string, data: Record<string, unknown> = {}, sessionId = conn) {
  const body = JSON.stringify({ event, sessionId, data, ts: Date.now() });
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = "sha256=" + createHmac("sha256", SECRET).update(`${ts}.${body}`).digest("hex");
  const res = await handleGatewayWebhookPost(
    new Request("https://x.test/api/public/wa-gateway/webhook", { method: "POST", body, headers: { "x-habitoo-timestamp": ts, "x-habitoo-signature": signature } }),
    { secret: SECRET, getDb: async () => client },
  );
  return res.status;
}
const one = async (sql: string, params: unknown[] = []) => (await db.query<Record<string, unknown>>(sql, params)).rows[0];
const connection = () => one("select * from whatsapp_connections where id = $1", [conn]);
const message = (waId: string) => one("select * from whatsapp_messages where wa_message_id = $1", [waId]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated; create role anon; create role service_role; create schema auth; create schema realtime;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid', true), '')::uuid$$;
    create table realtime.messages(id bigserial primary key, topic text, event text, private boolean);
    alter table realtime.messages enable row level security;
    create function realtime.topic() returns text language sql stable as $$select ''::text$$;
    create function realtime.send(payload jsonb, event text, topic text, private boolean) returns void language sql as
      $$insert into realtime.messages(topic, event, private) values (topic, event, private)$$;
    create table organizations(id uuid primary key);
    create table profiles(id uuid primary key, organization_id uuid);
    create table user_roles(user_id uuid, role text, organization_id uuid);
    create table contacts(id uuid primary key default gen_random_uuid(), organization_id uuid, phone text, whatsapp text, assigned_to uuid, created_at timestamptz default now());
    create function current_org() returns uuid language sql stable security definer as $$select organization_id from profiles where id = auth.uid()$$;
    create function is_superadmin() returns boolean language sql stable security definer as $$select false$$;
    create function is_org_admin() returns boolean language sql stable security definer as $$select false$$;
    create function ro_phone_key(_raw text) returns text language plpgsql immutable as $$
    declare v text := regexp_replace(coalesce(_raw, ''), '[^0-9+]', '', 'g');
    begin
      if left(v, 1) = '+' then v := substr(v, 2); end if;
      if left(v, 2) = '00' then v := substr(v, 3); end if;
      if left(v, 2) = '40' then v := substr(v, 3); elsif left(v, 1) = '0' then v := substr(v, 2); end if;
      if v ~ '^7[0-9]{8}$' or v ~ '^[23][0-9]{8}$' then return '+40' || v; end if;
      return null;
    end $$;
  `);
  for (const f of ["0383_whatsapp_base", "0384_whatsapp_messaging_templates", "0385_whatsapp_web_gateway"]) {
    await db.exec(readFileSync(`drizzle/migrations/${f}.sql`, "utf8"));
  }
  await db.exec(`
    insert into organizations values ('${ORG_A}');
    insert into profiles values ('${AGENT_GW}', '${ORG_A}'), ('${AGENT_CLOUD}', '${ORG_A}');
    insert into contacts(id, organization_id, phone) values ('${id(100)}', '${ORG_A}', '0722 111 222');
    insert into whatsapp_connections(user_id, organization_id, waba_id, phone_number_id, business_token_enc, status)
      values ('${AGENT_CLOUD}', '${ORG_A}', 'WABA1', 'PHONE1', 'v1.secret', 'connected');
    insert into whatsapp_connections(user_id, organization_id, provider, status) values ('${AGENT_GW}', '${ORG_A}', 'web_gateway', 'pending_qr');
    update whatsapp_connections set gateway_session_id = id::text where provider = 'web_gateway';
  `);
  conn = String((await one("select id from whatsapp_connections where provider = 'web_gateway'"))!["id"]);
}, 60000);
afterAll(async () => { await db.close(); });

describe("regulile conexiunii", () => {
  it("conexiunile existente rămân cloud_api", async () => {
    expect(await one("select provider, gateway_session_id from whatsapp_connections where user_id = $1", [AGENT_CLOUD])).toEqual({ provider: "cloud_api", gateway_session_id: null });
  });
  it("un agent are o singură conexiune, indiferent de provider", async () => {
    await expect(db.query(`insert into whatsapp_connections(user_id, organization_id, provider, status) values ('${AGENT_CLOUD}', '${ORG_A}', 'web_gateway', 'pending_qr')`)).rejects.toThrow();
  });
  it("web_gateway nu poate avea WABA sau token, iar stările sunt cele ale providerului", async () => {
    await expect(db.query("update whatsapp_connections set business_token_enc = 'x' where id = $1", [conn])).rejects.toThrow();
    await expect(db.query("update whatsapp_connections set status = 'error' where id = $1", [conn])).rejects.toThrow();
    await expect(db.query("update whatsapp_connections set status = 'pending_qr' where user_id = $1", [AGENT_CLOUD])).rejects.toThrow();
  });
});

describe("evenimentele sesiunii", () => {
  it("sesiune necunoscută: 200 și nimic scris", async () => {
    expect(await send("session.connected", { phone: "40700000000" }, "nu-exista")).toBe(200);
    expect(await connection()).toMatchObject({ status: "pending_qr", display_phone_number: null });
  });
  it("qr → conectat → reconectare → delogat", async () => {
    expect(await send("session.qr", { qr: "QR-DATA" })).toBe(200);
    expect(await connection()).toMatchObject({ status: "pending_qr" });
    expect(JSON.stringify(await connection())).not.toContain("QR-DATA");
    await send("session.connected", { phone: "40311000000", name: "Agent GW" });
    expect(await connection()).toMatchObject({ status: "connected", display_phone_number: "+40311000000", display_name: "Agent GW" });
    expect((await connection())!["connected_at"]).toBeTruthy();
    await send("session.risk", { risk: "critical" });
    expect(await connection()).toMatchObject({ status: "connected", last_error: "Risc ridicat de blocare — redu numărul de mesaje" });
    await send("session.disconnected", {});
    expect(await connection()).toMatchObject({ status: "reconnecting" });
    await send("session.disconnected", { final: true });
    expect(await connection()).toMatchObject({ status: "disconnected" });
    await send("session.logged_out");
    expect(await connection()).toMatchObject({ status: "logged_out", last_error: "Telefonul a fost deconectat sau numărul a fost restricționat" });
    expect((await connection())!["disconnected_at"]).toBeTruthy();
    await send("session.qr_expired");
    expect(await connection()).toMatchObject({ status: "disconnected" });
    await send("session.connected", { phone: "40311000000", name: "Agent GW" });
    expect(await connection()).toMatchObject({ status: "connected", last_error: null });
  });
});

describe("evenimentele mesajelor", () => {
  it("mesaj primit: legat de contact, idempotent", async () => {
    const data = { messageId: "GW.IN1", fromMe: false, phone: "40722111222", pushName: "Client Test", type: "text", text: "Mai este disponibil?", timestamp: 1796540400 };
    expect(await send("message.received", data)).toBe(200);
    expect(await send("message.received", data)).toBe(200);
    expect((await db.query("select 1 from whatsapp_messages where wa_message_id = 'GW.IN1'")).rows).toHaveLength(1);
    expect(await message("GW.IN1")).toMatchObject({ connection_id: conn, user_id: AGENT_GW, direction: "inbound", origin: "customer", status: "received",
      customer_phone: "+40722111222", customer_name: "Client Test", message_type: "text", body: "Mai este disponibil?", contact_id: id(100) });
  });
  it("mesaj trimis de pe telefon: outbound, apoi livrat și citit fără întoarcere", async () => {
    await send("message.received", { messageId: "GW.OUT1", fromMe: true, phone: "40722111222", pushName: "Agent GW", type: "text", text: "Da.", timestamp: 1796540460 });
    expect(await message("GW.OUT1")).toMatchObject({ direction: "outbound", origin: "phone_app", status: "sent", customer_name: null, contact_id: id(100) });
    await send("message.status", { messageId: "GW.OUT1", status: "read", timestamp: 1796540600 });
    await send("message.status", { messageId: "GW.OUT1", status: "delivered", timestamp: 1796540500 });
    const m = await message("GW.OUT1");
    expect(m).toMatchObject({ status: "read" });
    expect(m!["delivered_at"]).toBeTruthy();
    expect(m!["read_at"]).toBeTruthy();
  });
  it("mesaj trimis din Habitoo: message.sent pune id-ul real, chiar dacă ecoul a sosit primul", async () => {
    await db.query(
      `insert into whatsapp_messages(connection_id, organization_id, user_id, wa_message_id, client_message_id, direction, origin, customer_phone, body, status)
       values ($1, '${ORG_A}', '${AGENT_GW}', 'c-1', 'c-1', 'outbound', 'app', '+40722111222', 'Salut', 'accepted')`, [conn]);
    await send("message.received", { messageId: "GW.OUT2", fromMe: true, phone: "40722111222", type: "text", text: "Salut", timestamp: 1796540700 });
    expect(await send("message.sent", { clientMessageId: "c-1", messageId: "GW.OUT2", timestamp: 1796540700 })).toBe(200);
    const rows = (await db.query<Record<string, unknown>>("select * from whatsapp_messages where wa_message_id in ('c-1', 'GW.OUT2')")).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ wa_message_id: "GW.OUT2", client_message_id: "c-1", origin: "app", status: "sent" });
    expect(rows[0]!["sent_at"]).toBeTruthy();
    await send("message.status", { messageId: "GW.OUT2", status: "delivered" });
    expect(await message("GW.OUT2")).toMatchObject({ status: "delivered" });
  });
  it("message.failed: stare de eșec cu eroarea gateway-ului", async () => {
    await db.query(
      `insert into whatsapp_messages(connection_id, organization_id, user_id, wa_message_id, client_message_id, direction, origin, customer_phone, body, status)
       values ($1, '${ORG_A}', '${AGENT_GW}', 'c-2', 'c-2', 'outbound', 'app', '+40733000000', 'Test', 'accepted')`, [conn]);
    expect(await send("message.failed", { clientMessageId: "c-2", error: "not_on_whatsapp", detail: "Numărul nu are WhatsApp" })).toBe(200);
    const m = await message("c-2");
    expect(m).toMatchObject({ status: "failed", status_errors: { error: "not_on_whatsapp", detail: "Numărul nu are WhatsApp" } });
    expect(m!["failed_at"]).toBeTruthy();
  });
  it("client_message_id este unic", async () => {
    await expect(db.query(
      `insert into whatsapp_messages(connection_id, organization_id, user_id, wa_message_id, client_message_id, direction, origin, status)
       values ($1, '${ORG_A}', '${AGENT_GW}', 'alt-id', 'c-2', 'outbound', 'app', 'accepted')`, [conn])).rejects.toThrow();
  });
});
