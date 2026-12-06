import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { mapInboxRow } from "./inbox";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = id(1), AGENT = id(10), OTHER = id(11), ADMIN = id(20), SUPER = id(30);
const CONTACT = id(100), LEAD = id(200), LEAD_OF_CONTACT = id(201);
const UNKNOWN = "+40758433114", KNOWN = "+40722111222", LEAD_PHONE = "+40733000111", FOREIGN = "+447798703778";

async function as(uid: string | null) {
  await db.exec(`reset role; set test.uid='${uid ?? ""}'; ${uid ? "set role authenticated;" : ""}`);
}
async function inbox(uid: string) {
  await as(uid);
  const r = await db.query<Record<string, unknown>>("select * from whatsapp_inbox()");
  await as(null);
  return r.rows.map((x) => mapInboxRow({ ...x, last_at: (x["last_at"] as Date).toISOString() }));
}
async function unread(uid: string) {
  await as(uid);
  const r = await db.query<{ n: number }>("select whatsapp_unread_conversations() n");
  await as(null);
  return r.rows[0]!.n;
}
async function markRead(uid: string, phones: string[], contact: string | null = null) {
  await as(uid);
  const r = await db.query<{ n: number }>("select whatsapp_mark_read($1::text[], $2::uuid) n", [phones, contact]);
  await as(null);
  return r.rows[0]!.n;
}
let seq = 0;
/** Mesaj al agentului dat, cu `min` minute în urmă. */
async function message(user: string, phone: string, direction: "inbound" | "outbound", min: number, over: { body?: string; name?: string | null; status?: string; origin?: string; contact?: string | null } = {}) {
  await db.query(
    `insert into whatsapp_messages(connection_id, organization_id, user_id, wa_message_id, direction, origin, customer_phone, customer_name, contact_id, message_type, body, status, wa_timestamp)
     select c.id, c.organization_id, c.user_id, $2, $3, $4, $5, $6, $7, 'text', $8, $9, now() - make_interval(mins => $10)
     from whatsapp_connections c where c.user_id = $1`,
    [user, `wamid.${++seq}`, direction, over.origin ?? (direction === "inbound" ? "customer" : "app"), phone, over.name ?? null, over.contact ?? null,
      over.body ?? "Salut", over.status ?? (direction === "inbound" ? "received" : "sent"), min],
  );
}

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
    create table contacts(id uuid primary key default gen_random_uuid(), organization_id uuid, first_name text, last_name text, phone text, whatsapp text, assigned_to uuid, created_at timestamptz default now());
    create table leads(id uuid primary key default gen_random_uuid(), organization_id uuid, contact_id uuid, name text, phone text, deleted_at timestamptz, created_at timestamptz default now());
    grant select on contacts, leads to authenticated;
    grant usage on schema auth to authenticated;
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
  for (const f of ["0383_whatsapp_base", "0384_whatsapp_messaging_templates", "0385_whatsapp_web_gateway", "0386_whatsapp_gateway_send", "0387_whatsapp_inbox"]) {
    await db.exec(readFileSync(`drizzle/migrations/${f}.sql`, "utf8"));
  }
  await db.exec(`
    insert into organizations values ('${ORG}');
    insert into profiles values ('${AGENT}', '${ORG}'), ('${OTHER}', '${ORG}'), ('${ADMIN}', '${ORG}'), ('${SUPER}', null);
    insert into user_roles values ('${AGENT}', 'agent', '${ORG}'), ('${OTHER}', 'agent', '${ORG}'), ('${ADMIN}', 'agency_admin', '${ORG}'), ('${SUPER}', 'superadmin', null);
    insert into contacts(id, organization_id, first_name, last_name, phone) values ('${CONTACT}', '${ORG}', 'Ana', 'Pop', '0722 111 222');
    insert into leads(id, organization_id, contact_id, name, phone) values
      ('${LEAD}', '${ORG}', null, 'Mihai Lead', '0733 000 111'),
      ('${LEAD_OF_CONTACT}', '${ORG}', '${CONTACT}', 'Ana (cerere)', null),
      ('${id(202)}', '${ORG}', null, 'Lead șters', '0758 433 114');
    update leads set deleted_at = now() where id = '${id(202)}';
    insert into whatsapp_connections(user_id, organization_id, provider, status) values
      ('${AGENT}', '${ORG}', 'web_gateway', 'connected'), ('${OTHER}', '${ORG}', 'web_gateway', 'connected'), ('${ADMIN}', '${ORG}', 'web_gateway', 'connected');
    update whatsapp_connections set gateway_session_id = id::text;
  `);
  // Agentul: patru numere. Cel mai recent mesaj e pe numărul necunoscut.
  await message(AGENT, KNOWN, "inbound", 50, { name: "Anuța", contact: CONTACT, body: "Mai e disponibil?" });
  await message(AGENT, KNOWN, "outbound", 40, { contact: CONTACT, body: "Da, este.", status: "delivered" });
  await message(AGENT, LEAD_PHONE, "inbound", 30, { name: "Mihai W", body: "Bună" });
  await message(AGENT, FOREIGN, "outbound", 20, { body: "Hello", status: "failed" });
  await message(AGENT, UNKNOWN, "inbound", 10, { name: "Viorel", body: "Primul" });
  await message(AGENT, UNKNOWN, "inbound", 5, { name: "Viorel", body: "Al doilea" });
  // Doar starea a sosit, fără conținut: nu e o conversație.
  await message(AGENT, "+40799000000", "outbound", 1, { origin: "pending", status: "sent" });
  // Celălalt agent are propria conversație cu același client.
  await message(OTHER, UNKNOWN, "inbound", 2, { name: "Viorel", body: "Către celălalt agent" });
}, 60000);
afterAll(async () => { await db.close(); });

describe("lista conversațiilor", () => {
  it("grupează mesajele pe număr și le ordonează după ultimul mesaj", async () => {
    const list = await inbox(AGENT);
    expect(list.map((c) => c.phone)).toEqual([UNKNOWN, FOREIGN, LEAD_PHONE, KNOWN]);
    expect(list[0]).toMatchObject({ unread: 2, last: { direction: "inbound", text: "Al doilea" } });
    expect(list[1]).toMatchObject({ unread: 0, last: { direction: "outbound", text: "Hello", status: "failed" } });
    expect(list[3]).toMatchObject({ unread: 1, last: { direction: "outbound", text: "Da, este.", status: "delivered" } });
  });

  it("numele vine din CRM când numărul se potrivește: contact, apoi lead după număr", async () => {
    const byPhone = Object.fromEntries((await inbox(AGENT)).map((c) => [c.phone, c]));
    expect(byPhone[KNOWN]).toMatchObject({ name: "Ana Pop", nameSource: "contact", contactId: CONTACT, leadId: LEAD_OF_CONTACT, waName: "Anuța" });
    expect(byPhone[LEAD_PHONE]).toMatchObject({ name: "Mihai Lead", nameSource: "lead", contactId: null, leadId: LEAD });
  });

  it("număr care nu e în CRM: fără contact și fără lead (nici lead șters), cu numele de la WhatsApp sau numărul", async () => {
    const byPhone = Object.fromEntries((await inbox(AGENT)).map((c) => [c.phone, c]));
    expect(byPhone[UNKNOWN]).toMatchObject({ name: "Viorel", nameSource: "whatsapp", contactId: null, leadId: null });
    expect(byPhone[FOREIGN]).toMatchObject({ name: FOREIGN, nameSource: "phone", contactId: null, leadId: null });
  });
});

describe("vizibilitate", () => {
  it("fiecare vede doar conversațiile propriei conexiuni: nici alt agent, nici administratorul agenției, nici SuperAdmin", async () => {
    expect((await inbox(OTHER)).map((c) => [c.phone, c.last.text])).toEqual([[UNKNOWN, "Către celălalt agent"]]);
    expect(await inbox(ADMIN)).toEqual([]);
    expect(await inbox(SUPER)).toEqual([]);
    expect(await unread(ADMIN)).toBe(0);
    expect(await unread(SUPER)).toBe(0);
  });

  it("nimeni nu poate marca citite mesajele altui agent", async () => {
    expect(await markRead(OTHER, [KNOWN, LEAD_PHONE], CONTACT)).toBe(0);
    expect(await markRead(ADMIN, [UNKNOWN])).toBe(0);
    expect(await markRead(SUPER, [UNKNOWN])).toBe(0);
    expect(await unread(AGENT)).toBe(3);
    await as(null);
    await expect(db.query("select whatsapp_mark_read(array['+40758433114'])")).rejects.toThrow(/not_authenticated/);
  });
});

describe("citit / necitit", () => {
  it("insigna numără conversațiile cu mesaje primite necitite, iar deschiderea unei conversații o scade", async () => {
    expect(await unread(AGENT)).toBe(3);
    expect(await markRead(AGENT, [UNKNOWN])).toBe(2);
    expect(await unread(AGENT)).toBe(2);
    expect((await inbox(AGENT)).find((c) => c.phone === UNKNOWN)?.unread).toBe(0);
    // conversația celuilalt agent cu același număr rămâne necitită
    expect(await unread(OTHER)).toBe(1);
    // a doua deschidere nu mai schimbă nimic
    expect(await markRead(AGENT, [UNKNOWN])).toBe(0);
  });

  it("din fișa contactului se marchează după contact; un mesaj nou primit redevine necitit", async () => {
    expect(await markRead(AGENT, [], CONTACT)).toBe(1);
    expect(await unread(AGENT)).toBe(1);
    await message(AGENT, UNKNOWN, "inbound", 0, { name: "Viorel", body: "Al treilea" });
    expect(await unread(AGENT)).toBe(2);
    expect((await inbox(AGENT))[0]).toMatchObject({ phone: UNKNOWN, unread: 1, last: { text: "Al treilea" } });
  });
});
