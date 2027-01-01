// VD1 — lead-urile VDI.ro se salvează din nou, iar cele vechi intră fără notificări. Doar date inventate, fără rețea:
// regulile reale de unicitate și declanșatorul real al cozii AI, rulate într-o bază de date de probă.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { buildHomeActions } from "@/lib/daily-brief/actions";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG_A = id(1), ORG_B = id(2), AGENT = id(10), OTHER_AGENT = id(11), PROPERTY = id(20);
const THRESHOLD = "2027-01-02T08:00:00.000Z";
const OLD_DATE = "2026-12-15T09:30:00.000Z";
const NEW_DATE = "2027-01-02T09:00:00.000Z";

let db: PGlite;
const writes = new Set<string>();

/** Client minim peste baza de probă, cu apelurile pe care le face preluarea; fiecare tabel scris este reținut. */
function from(table: string) {
  let op: "select" | "insert" | "update" = "select";
  let cols = "*";
  let returning: string | null = null;
  let vals: Record<string, unknown> = {};
  const where: { sql: string; value?: unknown }[] = [];
  let tail = "";
  const param = (v: unknown) => (v !== null && typeof v === "object" ? JSON.stringify(v) : v);
  const iso = (row: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v]));
  const run = async () => {
    const params: unknown[] = [];
    const p = (v: unknown) => `$${params.push(param(v))}`;
    let sql: string;
    if (op === "insert") {
      writes.add(table);
      const keys = Object.keys(vals);
      sql = `insert into ${table}(${keys.join(",")}) values (${keys.map((k) => p(vals[k])).join(",")})`;
    } else if (op === "update") {
      writes.add(table);
      sql = `update ${table} set ${Object.keys(vals).map((k) => `${k} = ${p(vals[k])}`).join(", ")}`;
    } else sql = `select ${cols} from ${table}`;
    if (op !== "insert" && where.length) sql += ` where ${where.map((w) => ("value" in w ? w.sql.replace("?", p(w.value)) : w.sql)).join(" and ")}`;
    if (op === "select") sql += tail;
    else if (returning) sql += ` returning ${returning}`;
    try {
      return { rows: (await db.query<Record<string, unknown>>(sql, params)).rows.map(iso), error: null };
    } catch (e) {
      return { rows: [], error: { code: (e as { code?: string }).code ?? "XX000", message: "eroare de test" } };
    }
  };
  const q = {
    select: (c = "*") => ((op === "select" ? (cols = c) : (returning = c)), q),
    insert: (v: Record<string, unknown>) => ((op = "insert"), (vals = v), q),
    update: (v: Record<string, unknown>) => ((op = "update"), (vals = v), q),
    eq: (c: string, v: unknown) => (where.push({ sql: `${c} = ?`, value: v }), q),
    lt: (c: string, v: unknown) => (where.push({ sql: `${c} < ?`, value: v }), q),
    is: (c: string) => (where.push({ sql: `${c} is null` }), q),
    not: (c: string, kind: string, v: unknown) =>
      (where.push({ sql: kind === "is" ? `${c} is not null` : `${c} not in (${String(v).replace(/[()]/g, "").split(",").map((s) => `'${s}'`).join(",")})` }), q),
    order: (c: string, o?: { ascending?: boolean }) => ((tail += ` order by ${c} ${o?.ascending === false ? "desc" : "asc"}`), q),
    limit: (n: number) => ((tail += ` limit ${n}`), q),
    maybeSingle: async () => { const r = await run(); return { data: r.rows[0] ?? null, error: r.error }; },
    single: async () => { const r = await run(); return { data: r.rows[0] ?? null, error: r.error ?? (r.rows[0] ? null : { code: "PGRST116", message: "fără rând" }) }; },
    then: (ok: (v: { data: Record<string, unknown>[]; error: unknown }) => unknown, fail?: (e: unknown) => unknown) =>
      run().then((r) => ({ data: r.rows, error: r.error })).then(ok, fail),
  };
  return q;
}
const client = { from } as never;

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (t: string) => from(t) } }));
const sendServiceEmail = vi.fn();
vi.mock("@/lib/service-email.server", () => ({ sendServiceEmail: (...a: unknown[]) => sendServiceEmail(...a) }));
const pages = new Map<string, () => unknown>();
vi.mock("../crypto.server", () => ({ decryptPortalCredential: (v: string) => v }));
vi.mock("./client.server", () => ({
  vdiGetLeads: async (key: string) => {
    const page = pages.get(key);
    if (!page) throw new Error("agenție cu eroare");
    return { ok: true, body: page() };
  },
}));
const network = vi.fn(async () => { throw new Error("fără rețea în teste"); });

const rawLead = (leadId: string, date: string, extra: Record<string, unknown> = {}) => ({
  id: leadId, tip: "mesaj", data: date, nume: "Client Inventat", telefon: "0700000000", email: "client@example.test",
  mesaj: "Bună ziua, este disponibil?", oferta: { idintern: "1175", titlu: "Apartament de probă" }, ...extra,
});
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const count = async (table: string, cond = "true") => Number((await rows<{ n: number }>(`select count(*)::int n from ${table} where ${cond}`))[0]!.n);

async function receive(leadId: string, date: string, org = ORG_A, extra: Record<string, unknown> = {}) {
  const { recordVdiLeadEvent, processVdiLeadEvent } = await import("./leads.server");
  const raw = rawLead(leadId, date, extra);
  const recorded = await recordVdiLeadEvent(client, { organizationId: org, rawLead: raw, leadId, source: "poll" });
  if (recorded.eventId && !recorded.processed)
    await processVdiLeadEvent({ eventId: recorded.eventId, parsed: { organization_id: org, lead: raw }, attempts: 0 });
  return recorded;
}

beforeAll(async () => {
  db = new PGlite();
  const queueTrigger = readFileSync("drizzle/migrations/0275_lead_ai_insights.sql", "utf8")
    .match(/CREATE OR REPLACE FUNCTION public\.portal_messages_queue_lead_ai\(\)[\s\S]*?EXECUTE FUNCTION public\.portal_messages_queue_lead_ai\(\);/)![0];
  const uniqueRule = readFileSync("drizzle/migrations/0126_vdi_leads.sql", "utf8").split("\n").slice(2, 4).join("\n");
  expect(uniqueRule).toContain("WHERE external_event_id IS NOT NULL");
  await db.exec(`
    CREATE TABLE portal_webhook_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), portal text NOT NULL, organization_id uuid, http_method text,
      signature_present boolean, signature_valid boolean, signature_note text, headers jsonb, raw_payload text, parsed_payload jsonb, external_event_id text,
      process_note text, processed boolean NOT NULL DEFAULT false, attempts integer NOT NULL DEFAULT 0, last_attempt_at timestamptz, next_attempt_at timestamptz,
      received_at timestamptz NOT NULL DEFAULT now());
    ${uniqueRule}
    CREATE TABLE leads(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, property_id uuid, contact_id uuid, name text, phone text, email text,
      source text, stage text NOT NULL DEFAULT 'new', notes text, assigned_to uuid, last_interaction_at timestamptz, next_followup_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz);
    CREATE TABLE portal_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, portal text NOT NULL, property_id uuid, lead_id uuid,
      external_message_id text, sender_name text, sender_email text, sender_phone text, body text, sent_at timestamptz, expires_at timestamptz,
      direction text NOT NULL DEFAULT 'in', created_at timestamptz NOT NULL DEFAULT now());
    CREATE UNIQUE INDEX portal_messages_portal_external_key ON portal_messages(organization_id, portal, external_message_id) WHERE external_message_id IS NOT NULL;
    CREATE TABLE lead_ai_insights(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, lead_id uuid NOT NULL, message_id uuid NOT NULL UNIQUE,
      status text NOT NULL DEFAULT 'pending', skip_reason text, created_at timestamptz NOT NULL DEFAULT now());
    ${queueTrigger}
    CREATE TABLE lead_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, lead_id uuid, to_stage text, note text, actor_id uuid, created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, user_id uuid, type text, title text, body text, link text, created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE audit_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, action text, entity text, entity_id uuid, new_values jsonb);
    CREATE TABLE portal_listings(organization_id uuid, portal text, external_id text, property_id uuid);
    CREATE TABLE properties(id uuid PRIMARY KEY, organization_id uuid, title text, assigned_to uuid, deleted_at timestamptz);
    CREATE TABLE portal_agent_links(organization_id uuid, portal text, external_id text, user_id uuid);
    CREATE TABLE user_roles(user_id uuid, organization_id uuid, role text);
    CREATE TABLE platform_settings(key text PRIMARY KEY, value jsonb NOT NULL DEFAULT '{}'::jsonb, updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid);
    CREATE TABLE portal_connections(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, portal text, activated boolean, settings jsonb, portal_credentials_encrypted text);
  `);
  await db.query("insert into properties(id, organization_id, title, assigned_to) values ($1,$2,'Apartament de probă',$3)", [PROPERTY, ORG_A, AGENT]);
  await db.query("insert into portal_listings values ($1,'vdi','1175',$2)", [ORG_A, PROPERTY]);
  await db.query("insert into properties(id, organization_id, title, assigned_to) values ($1,$2,'Casă de probă',$3)", [id(21), ORG_B, OTHER_AGENT]);
  await db.query("insert into portal_listings values ($1,'vdi','1175',$2)", [ORG_B, id(21)]);
  vi.stubGlobal("fetch", network);
});
afterAll(async () => { vi.unstubAllGlobals(); await db.close(); });
beforeEach(async () => {
  await db.exec("truncate portal_webhook_events, leads, portal_messages, lead_ai_insights, lead_events, notifications, audit_logs, platform_settings, portal_connections");
  await db.query("insert into platform_settings(key, value) values ('vdi_leads_backfill_before', $1)", [JSON.stringify({ at: THRESHOLD })]);
  writes.clear(); pages.clear(); sendServiceEmail.mockClear(); network.mockClear();
});

describe("VD1 — salvarea lead-ului VDI.ro", () => {
  it("scrierea veche este refuzată cu 42P10 de regula parțială, iar cea nouă salvează lead-ul o singură dată", async () => {
    await expect(db.query("INSERT INTO portal_webhook_events(portal, external_event_id) VALUES('vdi','lead-inventat-1') ON CONFLICT (portal, external_event_id) DO NOTHING"))
      .rejects.toMatchObject({ code: "42P10" });
    const { recordVdiLeadEvent } = await import("./leads.server");
    const first = await recordVdiLeadEvent(client, { organizationId: ORG_A, rawLead: rawLead("lead-inventat-1", NEW_DATE), leadId: "lead-inventat-1", source: "poll" });
    expect(first).toMatchObject({ duplicate: false, processed: false });
    const again = await recordVdiLeadEvent(client, { organizationId: ORG_A, rawLead: rawLead("lead-inventat-1", NEW_DATE), leadId: "lead-inventat-1", source: "webhook" });
    expect(again).toEqual({ eventId: first.eventId, duplicate: true, processed: false });
    expect(await count("portal_webhook_events")).toBe(1);
  });

  it("același lead primit de două ori, și pe altă cale, rămâne unul singur, cu o singură notificare", async () => {
    await receive("lead-inventat-2", NEW_DATE);
    const second = await receive("lead-inventat-2", NEW_DATE);
    expect(second).toMatchObject({ duplicate: true, processed: true });
    // Altă cale: evenimentul lipsește, dar mesajul cu același identificator VDI are deja lead.
    await db.exec("delete from portal_webhook_events");
    await receive("lead-inventat-2", NEW_DATE);
    expect(await count("leads")).toBe(1);
    expect(await count("portal_messages")).toBe(1);
    expect(await count("notifications")).toBe(1);
    expect(await count("lead_events")).toBe(1);
  });

  it("lead-ul existent își păstrează starea, agentul și notele", async () => {
    await receive("lead-inventat-3", NEW_DATE);
    await db.query("update leads set stage='contacted', assigned_to=$1, notes='Notă scrisă de agent'", [OTHER_AGENT]);
    const before = await rows("select stage, assigned_to, notes, last_interaction_at from leads");
    await db.exec("delete from portal_webhook_events");
    await receive("lead-inventat-3", NEW_DATE);
    await receive("lead-inventat-3", OLD_DATE);
    expect(await rows("select stage, assigned_to, notes, last_interaction_at from leads")).toEqual(before);
    expect(await count("notifications")).toBe(1);
    expect(await count("lead_events")).toBe(1);
  });
});

describe("VD1 — o eroare nu oprește restul", () => {
  it("agenția cu eroare este sărită, iar cele de după ea primesc lead-urile; jurnalul nu conține date personale", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await db.query("insert into portal_connections(organization_id, portal, activated, settings, portal_credentials_encrypted) values ($1,'vdi',true,'{}','cheie-a'), ($2,'vdi',true,'{}','cheie-b')", [ORG_A, ORG_B]);
    pages.set("cheie-b", () => ({ leaduri: [rawLead("lead-inventat-4", NEW_DATE)], urmatorul_cursor: "c1", mai_sunt: false }));
    const { pollAllVdiLeads } = await import("./leads.server");
    expect(await pollAllVdiLeads(client, 20_000)).toEqual({ recorded: 1, failed: 1 });
    expect(await rows("select organization_id, assigned_to from leads")).toEqual([{ organization_id: ORG_B, assigned_to: OTHER_AGENT }]);
    expect((await rows<{ settings: { leads_cursor?: string } }>("select settings from portal_connections where organization_id=$1", [ORG_B]))[0]!.settings.leads_cursor).toBe("c1");
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).toContain(ORG_A);
    expect(logged).not.toMatch(/Client Inventat|0700000000|example\.test|cheie-/);
    log.mockRestore();
  });

  it("un lead care nu poate fi salvat nu le oprește pe celelalte, iar cursorul rămâne pe loc ca să fie reluat", async () => {
    const { pollVdiLeadsForConnection } = await import("./leads.server");
    const processed: string[] = [];
    const saveCursor = vi.fn(async () => undefined);
    const out = await pollVdiLeadsForConnection({
      fetchPage: async () => ({ ok: true, page: { leads: [rawLead("a", NEW_DATE), rawLead("b", NEW_DATE), rawLead("c", NEW_DATE)], nextCursor: "urmator", more: true } }),
      record: async (_org, _raw, leadId) => { if (leadId === "b") throw new Error("bază de date ocupată"); return { eventId: `ev-${leadId}`, duplicate: false, processed: false }; },
      process: async (eventId) => { processed.push(eventId); if (eventId === "ev-a") throw new Error("eroare la procesare"); },
      saveCursor,
    }, { organizationId: ORG_A, apiKey: "cheie", cursor: "vechi" });
    expect(processed).toEqual(["ev-a", "ev-c"]);
    expect(out).toEqual({ recorded: 2, rateLimited: false, error: "1 lead-uri nu au putut fi salvate" });
    expect(saveCursor).not.toHaveBeenCalled();
  });
});

describe("VD1 — lead-uri vechi și noi", () => {
  it("pragul se fixează o singură dată, la prima rulare", async () => {
    await db.exec("truncate platform_settings");
    const { vdiBackfillBefore } = await import("./leads.server");
    expect(await vdiBackfillBefore(client, new Date("2027-01-03T10:00:00.000Z"))).toBe("2027-01-03T10:00:00.000Z");
    expect(await vdiBackfillBefore(client, new Date("2027-02-01T10:00:00.000Z"))).toBe("2027-01-03T10:00:00.000Z");
    expect(await count("platform_settings")).toBe(1);
  });

  it("lead-ul creat înaintea pragului intră cu data lui, la agentul anunțului, ca primit de la VDI.ro, fără nimic trimis pe vreun canal", async () => {
    await receive("lead-inventat-5", OLD_DATE);
    const [lead] = await rows<Record<string, unknown>>("select * from leads");
    expect(lead).toMatchObject({ source: "vdi", assigned_to: AGENT, property_id: PROPERTY, stage: "new" });
    expect((lead!["created_at"] as Date).toISOString()).toBe(OLD_DATE);
    expect((await rows<{ created_at: Date }>("select created_at from lead_events"))[0]!.created_at.toISOString()).toBe(OLD_DATE);
    // Notificare în aplicație și pe telefon (telefonul citește aceleași rânduri).
    expect(await count("notifications")).toBe(0);
    // Lucru al AI-ului și răspuns pregătit automat: rândul din coadă există doar ca „sărit”.
    expect(await rows("select status, skip_reason from lead_ai_insights")).toEqual([{ status: "skipped", skip_reason: "backfill" }]);
    // E-mail, WhatsApp, AI și orice alt apel în afară.
    expect(sendServiceEmail).not.toHaveBeenCalled();
    expect(network).not.toHaveBeenCalled();
    // Nicio altă scriere: fără sarcini sau activități automate.
    expect([...writes].sort()).toEqual(["audit_logs", "lead_ai_insights", "lead_events", "leads", "portal_messages", "portal_webhook_events"]);
    // Avertizarea de întârziere „Lead-uri necontactate” nu apare pentru el; fără momentul intrării ar fi apărut.
    const row = { ...lead, created_at: OLD_DATE, last_interaction_at: (lead!["last_interaction_at"] as Date).toISOString() };
    const actions = (l: unknown) => buildHomeActions({ now: new Date(), scope: null, leads: [l], requests: [], activities: [], events: [], properties: [], matches: [], checks: [], listings: [], contracts: [], proposals: [], map: [] });
    expect(actions(row).filter((a) => a.kind === "new_lead")).toEqual([]);
    expect(actions({ ...row, last_interaction_at: OLD_DATE }).filter((a) => a.kind === "new_lead")).toHaveLength(1);
    expect((await rows<{ process_note: string }>("select process_note from portal_webhook_events"))[0]!.process_note).toBe("lead nou — creat înaintea reparației, fără notificări");
  });

  it("lead-ul vechi fără agent pe anunț nu anunță nici administratorii agenției", async () => {
    await db.query("insert into user_roles values ($1,$2,'agency_admin')", [OTHER_AGENT, ORG_A]);
    await receive("lead-inventat-6", OLD_DATE, ORG_A, { oferta: undefined });
    expect(await count("leads")).toBe(1);
    expect(await count("notifications")).toBe(0);
    await receive("lead-inventat-7", NEW_DATE, ORG_A, { oferta: undefined, email: "altul@example.test" });
    expect(await count("notifications")).toBe(1);
    await db.exec("truncate user_roles");
  });

  it("lead-ul creat după prag urmează drumul obișnuit: notificare pentru agent și analiză AI în coadă", async () => {
    await receive("lead-inventat-8", NEW_DATE);
    expect(await rows("select user_id, type, link from notifications")).toEqual([{ user_id: AGENT, type: "lead", link: "/app/leads" }]);
    expect(await rows("select status from lead_ai_insights")).toEqual([{ status: "pending" }]);
    const [lead] = await rows<{ created_at: Date; assigned_to: string }>("select created_at, assigned_to from leads");
    expect(lead!.assigned_to).toBe(AGENT);
    expect(Math.abs(lead!.created_at.getTime() - Date.now())).toBeLessThan(60_000);
  });
});
