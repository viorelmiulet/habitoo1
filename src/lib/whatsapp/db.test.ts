import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { processWhatsappEvent } from "./whatsapp.server";
import { echoPayload, inboundPayload, statusPayload } from "./test-fixtures";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG_A = id(1), ORG_B = id(2);
const AGENT_A = id(10), AGENT_A2 = id(11), ADMIN_A = id(12), ADMIN_B = id(20), SUPER = id(30);

async function as(uid: string | null) {
  await db.exec(`reset role; set test.uid='${uid ?? ""}'; ${uid ? "set role authenticated;" : ""}`);
}

/** Client minim peste PGlite, cu aceleași apeluri pe care le face serverul. */
const client = {
  rpc: async (name: string, args: Record<string, unknown>) => {
    try {
      const keys = Object.keys(args);
      const sql = `select ${name}(${keys.map((k, i) => `${k} => $${i + 1}${k === "_payload" || k === "_errors" ? "::jsonb" : ""}`).join(", ")}) r`;
      const vals = keys.map((k) => (k === "_payload" || k === "_errors" ? (args[k] == null ? null : JSON.stringify(args[k])) : args[k]));
      const r = await db.query<{ r: unknown }>(sql, vals);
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
  const ok = await processWhatsappEvent(client, { id: r.rows[0]!.id, payload, attempts: 0 });
  const ev = await db.query<{ processed_at: string | null }>("select processed_at from whatsapp_webhook_events where id = $1", [r.rows[0]!.id]);
  return { ok, processed: !!ev.rows[0]?.processed_at };
}
const message = async (waId: string) => {
  await as(null);
  return (await db.query<Record<string, unknown>>("select * from whatsapp_messages where wa_message_id = $1", [waId])).rows[0];
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated; create role anon; create role service_role; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid', true), '')::uuid$$;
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
    insert into organizations values ('${ORG_A}'), ('${ORG_B}');
    insert into profiles values ('${AGENT_A}', '${ORG_A}'), ('${AGENT_A2}', '${ORG_A}'), ('${ADMIN_A}', '${ORG_A}'), ('${ADMIN_B}', '${ORG_B}'), ('${SUPER}', null);
    insert into user_roles values ('${AGENT_A}', 'agent', '${ORG_A}'), ('${AGENT_A2}', 'agent', '${ORG_A}'),
      ('${ADMIN_A}', 'agency_admin', '${ORG_A}'), ('${ADMIN_B}', 'agency_admin', '${ORG_B}'), ('${SUPER}', 'superadmin', null);
    insert into whatsapp_connections(user_id, organization_id, waba_id, phone_number_id, display_phone_number, display_name, business_token_enc, status, connected_at)
      values ('${AGENT_A}', '${ORG_A}', 'WABA1', 'PHONE1', '+40 311 000 000', 'Agent A', 'v1.secret', 'connected', now()),
             ('${AGENT_A2}', '${ORG_A}', 'WABA2', 'PHONE2', '+40 311 000 002', 'Agent A2', 'v1.secret2', 'connected', now()),
             ('${ADMIN_B}', '${ORG_B}', 'WABA3', 'PHONE3', '+40 311 000 003', 'Admin B', 'v1.secret3', 'connected', now());
    insert into contacts(id, organization_id, phone) values ('${id(100)}', '${ORG_A}', '0722 111 222');
    insert into contacts(id, organization_id, phone) values ('${id(101)}', '${ORG_B}', '0722111222');
  `);
}, 60000);
afterAll(async () => { await db.close(); });

describe("salvarea notificărilor", () => {
  it("mesaj primit: se salvează pe conexiunea agentului și se leagă de contactul agenției", async () => {
    expect(await deliver(inboundPayload)).toEqual({ ok: true, processed: true });
    const m = await message("wamid.IN1");
    expect(m).toMatchObject({ user_id: AGENT_A, organization_id: ORG_A, direction: "inbound", origin: "customer", status: "received",
      customer_phone: "+40722111222", customer_name: "Client Test", body: "Bună ziua, mai este disponibil?", contact_id: id(100) });
    // reluarea aceleiași notificări nu dublează mesajul
    await deliver(inboundPayload);
    await as(null);
    expect((await db.query("select 1 from whatsapp_messages where wa_message_id = 'wamid.IN1'")).rows).toHaveLength(1);
  });

  it("număr fără contact în agenție: mesajul rămâne neasociat și nu se creează nimic", async () => {
    const p = JSON.parse(JSON.stringify(inboundPayload).replaceAll("40722111222", "40733999888").replace("wamid.IN1", "wamid.IN2"));
    await deliver(p);
    expect(await message("wamid.IN2")).toMatchObject({ contact_id: null, customer_phone: "+40733999888" });
    await as(null);
    expect((await db.query("select 1 from contacts")).rows).toHaveLength(2);
  });

  it("ecou din aplicația de pe telefon și stări care nu merg înapoi", async () => {
    await deliver(echoPayload);
    expect(await message("wamid.OUT1")).toMatchObject({ direction: "outbound", origin: "phone_app", status: "sent", body: "Da, este disponibil.", contact_id: id(100) });
    await deliver(statusPayload("delivered", "1796540500"));
    await deliver(statusPayload("read", "1796540600"));
    await deliver(statusPayload("sent", "1796540470")); // sosit târziu
    const m = await message("wamid.OUT1");
    expect(m).toMatchObject({ status: "read" });
    expect(m!["delivered_at"]).toBeTruthy();
    expect(m!["read_at"]).toBeTruthy();
    // reluarea nu rescrie momentul deja stabilit
    const before = m!["read_at"];
    await deliver(statusPayload("read", "1796549999"));
    expect((await message("wamid.OUT1"))!["read_at"]).toEqual(before);
  });

  it("stare sosită înaintea ecoului: se păstrează, iar ecoul completează mesajul", async () => {
    await deliver(statusPayload("delivered", "1796541000", "wamid.OUT2"));
    expect(await message("wamid.OUT2")).toMatchObject({ origin: "pending", status: "delivered", body: null });
    await deliver(JSON.parse(JSON.stringify(echoPayload).replace("wamid.OUT1", "wamid.OUT2")));
    expect(await message("wamid.OUT2")).toMatchObject({ origin: "phone_app", status: "delivered", body: "Da, este disponibil." });
  });

  it("număr neconectat: notificarea se confirmă fără mesaj", async () => {
    const p = JSON.parse(JSON.stringify(inboundPayload).replace("PHONE1", "PHONE404").replace("wamid.IN1", "wamid.IN404"));
    expect(await deliver(p)).toEqual({ ok: true, processed: true });
    expect(await message("wamid.IN404")).toBeUndefined();
  });
});

describe("drepturi de acces (RLS)", () => {
  const cols = "user_id, display_phone_number, status";
  const users = async () => (await db.query<{ user_id: string }>(`select ${cols} from whatsapp_connections order by user_id`)).rows.map((r) => r.user_id);

  it("agentul își vede doar conexiunea lui", async () => {
    await as(AGENT_A);
    expect(await users()).toEqual([AGENT_A]);
    await as(AGENT_A2);
    expect(await users()).toEqual([AGENT_A2]);
  });
  it("administratorul vede conexiunile agenției lui, nu pe ale altei agenții", async () => {
    await as(ADMIN_A);
    expect(await users()).toEqual([AGENT_A, AGENT_A2]);
    await as(ADMIN_B);
    expect(await users()).toEqual([ADMIN_B]);
  });
  it("SuperAdmin vede tot", async () => {
    await as(SUPER);
    expect(await users()).toHaveLength(3);
  });
  it("tokenul nu poate fi citit și conexiunea nu poate fi scrisă din aplicație", async () => {
    for (const u of [AGENT_A, ADMIN_A, SUPER]) {
      await as(u);
      await expect(db.query("select business_token_enc from whatsapp_connections")).rejects.toThrow(/permission denied/);
      await expect(db.query("select * from whatsapp_connections")).rejects.toThrow(/permission denied/);
      await expect(db.query("update whatsapp_connections set status = 'connected'")).rejects.toThrow(/permission denied/);
    }
  });
  it("mesajele: doar agentul lor și SuperAdmin; inboxul și funcțiile sunt doar pentru server", async () => {
    const count = async () => (await db.query("select 1 from whatsapp_messages")).rows.length;
    await as(AGENT_A);
    expect(await count()).toBeGreaterThan(0);
    await as(AGENT_A2);
    expect(await count()).toBe(0);
    await as(ADMIN_A);
    expect(await count()).toBe(0);
    await as(SUPER);
    expect(await count()).toBeGreaterThan(0);
    await as(AGENT_A);
    await expect(db.query("select 1 from whatsapp_webhook_events")).rejects.toThrow(/permission denied/);
    await expect(db.query("select whatsapp_match_contact($1, $2, '0722111222')", [ORG_B, AGENT_A])).rejects.toThrow(/permission denied/);
  });
});
