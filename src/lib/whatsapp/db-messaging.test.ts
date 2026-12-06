import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { processWhatsappEvent } from "./whatsapp.server";
import { inboundPayload, statusPayload } from "./test-fixtures";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG_A = id(1);
const AGENT_A = id(10), AGENT_A2 = id(11), SUPER = id(30);
const JSONB = new Set(["_payload", "_errors"]);

async function as(uid: string | null) {
  await db.exec(`reset role; set test.uid='${uid ?? ""}'; ${uid ? "set role authenticated;" : ""}`);
}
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
    update: (vals: Record<string, unknown>) => ({
      eq: async (col: string, v: unknown) => {
        const keys = Object.keys(vals);
        await db.query(`update ${table} set ${keys.map((k, i) => `${k} = $${i + 1}`).join(", ")} where ${col} = $${keys.length + 1}`, [...keys.map((k) => vals[k]), v]);
        return { error: null };
      },
    }),
  }),
};
async function deliver(payload: unknown) {
  await as(null);
  const r = await db.query<{ id: string }>("insert into whatsapp_webhook_events(body_sha256, payload) values (gen_random_uuid()::text, $1::jsonb) returning id", [JSON.stringify(payload)]);
  return processWhatsappEvent(client, { id: r.rows[0]!.id, payload, attempts: 0 });
}
const one = async <T extends Record<string, unknown>>(sql: string, params: unknown[] = []) => {
  await as(null);
  return (await db.query<T>(sql, params)).rows[0];
};
const templateEvent = (event: string, reason = "NONE", templateId = 900) => ({
  object: "whatsapp_business_account",
  entry: [{ id: "WABA1", changes: [{ field: "message_template_status_update",
    value: { event, message_template_id: templateId, message_template_name: "confirmare_vizionare", message_template_language: "ro", reason } }] }],
});

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated; create role anon; create role service_role; create schema auth; create schema realtime;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid', true), '')::uuid$$;
    create table realtime.messages(id bigserial primary key, topic text, event text, private boolean);
    alter table realtime.messages enable row level security;
    create function realtime.topic() returns text language sql stable as $$select nullif(current_setting('test.topic', true), '')$$;
    create function realtime.send(payload jsonb, event text, topic text, private boolean) returns void language sql as
      $$insert into realtime.messages(topic, event, private) values (topic, event, private)$$;
    create table organizations(id uuid primary key);
    create table profiles(id uuid primary key, organization_id uuid);
    create table user_roles(user_id uuid, role text, organization_id uuid);
    create table contacts(id uuid primary key default gen_random_uuid(), organization_id uuid, phone text, whatsapp text, assigned_to uuid, created_at timestamptz default now());
    create function current_org() returns uuid language sql stable security definer as $$select organization_id from profiles where id = auth.uid()$$;
    create function is_superadmin() returns boolean language sql stable security definer as $$select exists(select 1 from user_roles where user_id = auth.uid() and role = 'superadmin')$$;
    create function is_org_admin() returns boolean language sql stable security definer as $$select exists(select 1 from user_roles where user_id = auth.uid() and (role = 'superadmin' or (role = 'agency_admin' and organization_id = current_org())))$$;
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
  await db.exec(readFileSync("drizzle/migrations/0383_whatsapp_base.sql", "utf8"));
  await db.exec(`
    insert into organizations values ('${ORG_A}');
    insert into profiles values ('${AGENT_A}', '${ORG_A}'), ('${AGENT_A2}', '${ORG_A}'), ('${SUPER}', null);
    insert into user_roles values ('${AGENT_A}', 'agent', '${ORG_A}'), ('${AGENT_A2}', 'agent', '${ORG_A}'), ('${SUPER}', 'superadmin', null);
    insert into whatsapp_connections(user_id, organization_id, waba_id, phone_number_id, business_token_enc, status, connected_at)
      values ('${AGENT_A}', '${ORG_A}', 'WABA1', 'PHONE1', 'v1.secret', 'connected', now()),
             ('${AGENT_A2}', '${ORG_A}', 'WABA2', 'PHONE2', 'v1.secret2', 'connected', now());
  `);
  // Mesaj primit înainte ca numărul să fie al vreunui contact: rămâne neasociat până la migrare.
  await deliver(inboundPayload);
  await db.exec(`insert into contacts(id, organization_id, phone) values ('${id(100)}', '${ORG_A}', '0722 111 222');`);
  await db.exec(readFileSync("drizzle/migrations/0384_whatsapp_messaging_templates.sql", "utf8"));
  await db.exec(`
    insert into whatsapp_templates(connection_id, organization_id, user_id, waba_id, meta_template_id, name, language, category, status)
      select id, organization_id, user_id, waba_id, '900', 'confirmare_vizionare', 'ro', 'UTILITY', 'pending' from whatsapp_connections where user_id = '${AGENT_A}';
    insert into whatsapp_templates(connection_id, organization_id, user_id, waba_id, meta_template_id, name, language, category, status)
      select id, organization_id, user_id, waba_id, '901', 'confirmare_vizionare', 'ro', 'UTILITY', 'pending' from whatsapp_connections where user_id = '${AGENT_A2}';
  `);
}, 60000);
afterAll(async () => { await db.close(); });

describe("legarea de contact", () => {
  it("mesajele deja primite se leagă o singură dată de contactul cu același număr", async () => {
    expect(await one("select contact_id from whatsapp_messages where wa_message_id = 'wamid.IN1'")).toEqual({ contact_id: id(100) });
  });

  it("mesajele neasociate se leagă automat când contactul primește numărul", async () => {
    await deliver(JSON.parse(JSON.stringify(inboundPayload).replaceAll("40722111222", "40733999888").replace("wamid.IN1", "wamid.IN2")));
    expect(await one("select contact_id from whatsapp_messages where wa_message_id = 'wamid.IN2'")).toEqual({ contact_id: null });
    await db.exec(`insert into contacts(id, organization_id, phone) values ('${id(101)}', '${ORG_A}', null);`);
    expect(await one("select contact_id from whatsapp_messages where wa_message_id = 'wamid.IN2'")).toEqual({ contact_id: null });
    await db.exec(`update contacts set whatsapp = '0733 999 888' where id = '${id(101)}';`);
    expect(await one("select contact_id from whatsapp_messages where wa_message_id = 'wamid.IN2'")).toEqual({ contact_id: id(101) });
    // legătura existentă a altui mesaj nu se schimbă
    expect(await one("select contact_id from whatsapp_messages where wa_message_id = 'wamid.IN1'")).toEqual({ contact_id: id(100) });
  });
});

describe("mesaje trimise din Habitoo", () => {
  const record = (user: string, waId: string) => client.rpc("whatsapp_record_outbound", {
    _user: user, _wa_message_id: waId, _customer_phone: "+40722111222", _message_type: "text", _body: "Bună ziua!", _template_name: null, _payload: { type: "text" },
  });

  it("se salvează pe conexiunea agentului, iar stările urcă: trimis → livrat → citit", async () => {
    await as(null);
    expect((await record(AGENT_A, "wamid.APP1")).error).toBeNull();
    expect(await one("select user_id, origin, status, direction, contact_id from whatsapp_messages where wa_message_id = 'wamid.APP1'"))
      .toEqual({ user_id: AGENT_A, origin: "app", status: "accepted", direction: "outbound", contact_id: id(100) });
    for (const [s, expected] of [["sent", "sent"], ["delivered", "delivered"], ["read", "read"], ["delivered", "read"]] as const) {
      await deliver(statusPayload(s, "1796540500", "wamid.APP1"));
      expect(await one("select status from whatsapp_messages where wa_message_id = 'wamid.APP1'")).toEqual({ status: expected });
    }
  });

  it("starea sosită înaintea salvării se păstrează", async () => {
    await deliver(statusPayload("delivered", "1796541000", "wamid.APP2"));
    await as(null);
    await record(AGENT_A, "wamid.APP2");
    expect(await one("select origin, status, body from whatsapp_messages where wa_message_id = 'wamid.APP2'")).toEqual({ origin: "app", status: "delivered", body: "Bună ziua!" });
  });

  it("fiecare scriere sună o singură dată pe subiectul privat al agentului", async () => {
    await as(null);
    await db.exec("delete from realtime.messages");
    await record(AGENT_A, "wamid.APP3");
    const rows = (await db.query<{ topic: string; private: boolean }>("select distinct topic, private from realtime.messages")).rows;
    expect(rows).toEqual([{ topic: `whatsapp:${AGENT_A}`, private: true }]);
  });
});

describe("starea șabloanelor din webhook", () => {
  const status = () => one<{ status: string; rejected_reason: string | null }>(`select status, rejected_reason from whatsapp_templates where user_id = '${AGENT_A}'`);

  it("aprobat, apoi respins cu motiv; șablonul altui WABA rămâne neatins", async () => {
    expect(await deliver(templateEvent("APPROVED"))).toBe(true);
    expect(await status()).toEqual({ status: "approved", rejected_reason: null });
    await deliver(templateEvent("REJECTED", "INVALID_FORMAT"));
    expect(await status()).toEqual({ status: "rejected", rejected_reason: "INVALID_FORMAT" });
    expect(await one(`select status from whatsapp_templates where user_id = '${AGENT_A2}'`)).toEqual({ status: "pending" });
  });

  it("șablon necunoscut: notificarea se confirmă fără efect", async () => {
    expect(await deliver(templateEvent("APPROVED", "NONE", 12345))).toBe(true);
    expect(await status()).toEqual({ status: "rejected", rejected_reason: "INVALID_FORMAT" });
  });
});

describe("drepturi de acces (RLS)", () => {
  it("agentul își vede doar șabloanele și mesajele lui", async () => {
    await as(AGENT_A2);
    expect((await db.query("select 1 from whatsapp_templates")).rows).toHaveLength(1);
    expect((await db.query("select 1 from whatsapp_messages")).rows).toHaveLength(0);
    await as(AGENT_A);
    expect((await db.query<{ user_id: string }>("select distinct user_id from whatsapp_messages")).rows).toEqual([{ user_id: AGENT_A }]);
    await as(SUPER);
    expect((await db.query("select 1 from whatsapp_templates")).rows).toHaveLength(2);
  });

  it("agentul nu poate scrie mesaje sau șabloane și nu poate trimite în numele altui agent", async () => {
    await as(AGENT_A2);
    await expect(db.query(`select whatsapp_record_outbound('${AGENT_A}', 'wamid.X', '+40722111222', 'text', 'x', null, null)`)).rejects.toThrow(/permission denied/);
    await expect(db.query(`insert into whatsapp_messages(connection_id, organization_id, user_id, wa_message_id, direction, origin)
      select id, organization_id, user_id, 'wamid.Y', 'outbound', 'app' from whatsapp_connections`)).rejects.toThrow(/permission denied/);
    await expect(db.query("update whatsapp_templates set status = 'approved'")).rejects.toThrow(/permission denied/);
    await expect(db.query("delete from whatsapp_templates")).rejects.toThrow(/permission denied/);
    await expect(db.query("select whatsapp_apply_template_status('WABA1', '900', null, null, 'APPROVED', null)")).rejects.toThrow(/permission denied/);
  });

  it("semnalul live poate fi citit doar pe subiectul propriu", async () => {
    await as(null);
    await db.exec(`grant usage on schema realtime to authenticated; grant select on realtime.messages to authenticated;
      delete from realtime.messages; insert into realtime.messages(topic, event, private) values ('whatsapp:${AGENT_A}', 'changed', true);`);
    await as(AGENT_A2);
    await db.exec(`set test.topic = 'whatsapp:${AGENT_A}'`);
    expect((await db.query("select 1 from realtime.messages")).rows).toHaveLength(0);
    await as(AGENT_A);
    await db.exec(`set test.topic = 'whatsapp:${AGENT_A}'`);
    expect((await db.query("select 1 from realtime.messages")).rows).toHaveLength(1);
  });
});
