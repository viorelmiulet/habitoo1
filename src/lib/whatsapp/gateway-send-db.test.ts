import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { sendGatewayText } from "./gateway-send.server";
import { WHATSAPP_GATEWAY_LIMITS } from "./gateway-limits";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG_A = id(1), AGENT_GW = id(10), AGENT_CLOUD = id(11);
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


const env = { WA_GATEWAY_URL: "https://gw.test", WA_GATEWAY_SECRET: "s", PORTAL_RELAY_KEY: "r" };
let seq = 0;
const one = async (sql: string, params: unknown[] = []) => (await db.query<Record<string, unknown>>(sql, params)).rows[0];
const phoneNo = (n: number) => `+4072200${String(n).padStart(4, "0")}`;
async function sendTo(phone: string, status = 202) {
  const f = vi.fn<typeof fetch>(async () => new Response(null, { status }));
  const out = await sendGatewayText(client, { userId: AGENT_GW, status: "connected", sessionId: conn, phone, text: "Salut" }, { newId: () => `cid-${++seq}`, gateway: { fetch: f, env } });
  return { out, f };
}
/** Mută în trecut mesajele trimise până acum, ca să nu le prindă pauza dintre mesaje. */
const age = (interval: string) => db.query(`update whatsapp_messages set created_at = created_at - interval '${interval}' where user_id = $1`, [AGENT_GW]);
const clear = () => db.query("delete from whatsapp_messages where user_id = $1", [AGENT_GW]);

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
  for (const f of ["0383_whatsapp_base", "0384_whatsapp_messaging_templates", "0385_whatsapp_web_gateway", "0386_whatsapp_gateway_send"]) {
    await db.exec(readFileSync(`drizzle/migrations/${f}.sql`, "utf8"));
  }
  await db.exec(`
    insert into organizations values ('${ORG_A}');
    insert into profiles values ('${AGENT_GW}', '${ORG_A}'), ('${AGENT_CLOUD}', '${ORG_A}');
    insert into contacts(id, organization_id, phone) values ('${id(100)}', '${ORG_A}', '0722 111 222');
    insert into whatsapp_connections(user_id, organization_id, waba_id, phone_number_id, business_token_enc, status)
      values ('${AGENT_CLOUD}', '${ORG_A}', 'WABA1', 'PHONE1', 'v1.secret', 'connected');
    insert into whatsapp_connections(user_id, organization_id, provider, status) values ('${AGENT_GW}', '${ORG_A}', 'web_gateway', 'connected');
    update whatsapp_connections set gateway_session_id = id::text where provider = 'web_gateway';
  `);
  conn = String((await one("select id from whatsapp_connections where provider = 'web_gateway'"))!["id"]);
}, 60000);
afterAll(async () => { await db.close(); });


describe("trimiterea prin gateway în baza de date", () => {
  it("rândul e înscris pending, outbound, din Habitoo, legat de contact, cu id-ul provizoriu", async () => {
    const { out, f } = await sendTo("+40722111222");
    expect(out).toMatchObject({ ok: true, clientMessageId: "cid-1" });
    expect(f).toHaveBeenCalledTimes(1);
    expect(await one("select * from whatsapp_messages where client_message_id = 'cid-1'")).toMatchObject({
      wa_message_id: "cid-1", direction: "outbound", origin: "app", status: "pending", customer_phone: "+40722111222",
      contact_id: id(100), body: "Salut", message_type: "text", connection_id: conn,
    });
  });

  it("message.sent îl confirmă cu id-ul real", async () => {
    await client.rpc("whatsapp_gateway_mark_sent", { _session_id: conn, _client_message_id: "cid-1", _wa_message_id: "WAID-1", _at: new Date().toISOString() });
    expect(await one("select wa_message_id, status from whatsapp_messages where client_message_id = 'cid-1'")).toEqual({ wa_message_id: "WAID-1", status: "sent" });
  });

  it("cel mult un mesaj la 5 secunde", async () => {
    const { out, f } = await sendTo("+40722111222");
    expect(out).toMatchObject({ ok: false, kind: "rate_limited" });
    expect((out as { message: string }).message).toMatch(/^Trimiți prea repede\. Mai așteaptă \d secunde/);
    expect(f).not.toHaveBeenCalled();
    await age("6 seconds");
    expect((await sendTo("+40722111222")).out.ok).toBe(true);
  });

  it("eșecul apelului marchează rândul failed", async () => {
    await age("6 seconds");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { out } = await sendTo("+40722111222", 500);
    warn.mockRestore();
    expect(out).toMatchObject({ ok: false, kind: "gateway" });
    expect(await one(`select status, status_errors from whatsapp_messages where client_message_id = 'cid-${seq}'`)).toEqual({ status: "failed", status_errors: { error: "http", detail: "http_500" } });
  });

  it("cel mult 30 de mesaje pe oră", async () => {
    await clear();
    for (let i = 0; i < WHATSAPP_GATEWAY_LIMITS.maxPerHour; i++) {
      expect((await sendTo("+40722111222")).out.ok).toBe(true);
      await age("1 minute");
    }
    const { out, f } = await sendTo("+40722111222");
    expect(out).toMatchObject({ ok: false, kind: "rate_limited" });
    expect((out as { message: string }).message).toMatch(/^Ai atins limita de 30 de mesaje pe oră\. Poți trimite din nou peste \d+ (de )?minute/);
    expect(f).not.toHaveBeenCalled();
    await age("31 minutes");
    expect((await sendTo("+40722111222")).out.ok).toBe(true);
  });

  it("cel mult 20 de conversații noi pe zi; numerele cunoscute nu se numără", async () => {
    await clear();
    // Clientul a scris primul: nu e conversație nouă.
    await client.rpc("whatsapp_gateway_store_message", { _session_id: conn, _wa_message_id: "IN-1", _from_me: false, _customer_phone: "+40733000001", _customer_name: "Client", _message_type: "text", _body: "Bună", _payload: {}, _wa_timestamp: new Date().toISOString() });
    for (let i = 0; i < WHATSAPP_GATEWAY_LIMITS.maxNewConversationsPerDay; i++) {
      expect((await sendTo(phoneNo(i))).out.ok).toBe(true);
      await age("3 minutes 1 second");
    }
    const blocked = await sendTo(phoneNo(999));
    expect(blocked.out).toMatchObject({ ok: false, kind: "rate_limited" });
    expect((blocked.out as { message: string }).message).toMatch(/^Ai atins limita de 20 de conversații noi pe zi\. Poți scrie unui număr nou peste \d+ (de )?ore/);
    expect(blocked.f).not.toHaveBeenCalled();
    // Cui i-a mai scris sau cine i-a scris primește în continuare mesaje.
    expect((await sendTo(phoneNo(3))).out.ok).toBe(true);
    await age("6 seconds");
    expect((await sendTo("+40733000001")).out.ok).toBe(true);
  });

  it("conexiunea neconectată sau a altui agent nu înscrie nimic", async () => {
    await age("6 seconds");
    await db.query("update whatsapp_connections set status = 'reconnecting' where id = $1", [conn]);
    const before = await one("select count(*)::int n from whatsapp_messages");
    const f = vi.fn<typeof fetch>();
    expect(await sendGatewayText(client, { userId: AGENT_GW, status: "connected", sessionId: conn, phone: "+40722111222", text: "x" }, { gateway: { fetch: f, env } })).toMatchObject({ ok: false, kind: "not_connected" });
    expect(await sendGatewayText(client, { userId: AGENT_CLOUD, status: "connected", sessionId: conn, phone: "+40722111222", text: "x" }, { gateway: { fetch: f, env } })).toMatchObject({ ok: false, kind: "not_connected" });
    expect(await one("select count(*)::int n from whatsapp_messages")).toEqual(before);
    expect(f).not.toHaveBeenCalled();
  });
});
