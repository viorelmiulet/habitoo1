import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

/** EX2 pe SQL-ul real al migrării, într-o bază izolată: fără portaluri și fără emailuri. */
const SQL = readFileSync(process.env["EX2_SQL"] ?? "drizzle/migrations/0434_ex2_storia_unit_expiry.sql", "utf8");
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = id(1), AGENT = id(10), DEV = id(30), OTHER_DEV = id(31);
const REASON = "Expirat pe Storia";

let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE profiles(id uuid primary key,organization_id uuid);
    CREATE TABLE developments(id uuid primary key,organization_id uuid,name text,assigned_to uuid,created_by uuid,deleted_at timestamptz);
    CREATE TABLE properties(id uuid primary key,organization_id uuid,development_id uuid,deleted_at timestamptz,development_withdrawn_at timestamptz,status text DEFAULT 'active');
    CREATE TABLE storia_development_units(id uuid primary key,development_id uuid,property_id uuid,organization_id uuid,transaction_kind text,external_uuid text,status text);
    CREATE TABLE portal_publications(organization_id uuid,property_id uuid,portal_key text,enabled boolean,status text,last_error text,last_synced_at timestamptz,updated_at timestamptz,withdraw_reason text,withdrawn_at timestamptz);
    CREATE TABLE portal_operation_logs(organization_id uuid,portal text,property_id uuid,operation text,success boolean,external_id text,portal_response jsonb);
    CREATE TABLE audit_logs(organization_id uuid,action text,entity text,entity_id uuid,old_values jsonb,new_values jsonb);
    CREATE TABLE notifications(id uuid primary key default gen_random_uuid(),organization_id uuid,user_id uuid,type text,title text,body text,link text,read_at timestamptz,created_at timestamptz default now());
    CREATE TABLE development_portal_selections(development_id uuid,portal_key text,enabled boolean);
    CREATE TABLE storia_development_jobs(id uuid default gen_random_uuid(),unit_id uuid,operation text,status text);
    CREATE TABLE portal_publish_jobs(id uuid default gen_random_uuid(),property_id uuid);
    CREATE FUNCTION development_parent_only_portals() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT ARRAY['housera'] $$;
  `);
  // „Reia unitățile rămase” și resincronizarea aleg unitățile cu același selector (PP3).
  await db.exec(readFileSync("drizzle/migrations/0429_pp3_development_portal_resume_units.sql", "utf8"));
  await db.exec(SQL);
});
afterAll(async () => db.close());

beforeEach(async () => {
  await db.exec(`TRUNCATE profiles,developments,properties,storia_development_units,portal_publications,portal_operation_logs,audit_logs,notifications,development_portal_selections,storia_development_jobs,portal_publish_jobs;
    INSERT INTO profiles VALUES('${AGENT}','${ORG}');
    INSERT INTO developments(id,organization_id,name,assigned_to) VALUES('${DEV}','${ORG}','Parcul Verde','${AGENT}'),('${OTHER_DEV}','${ORG}','Alt ansamblu','${AGENT}');
    INSERT INTO development_portal_selections VALUES('${DEV}','storia',true),('${OTHER_DEV}','storia',true);`);
});

const prop = (n: number) => id(1000 + n);
const unitId = (n: number, tx: "sale" | "rent" = "sale") => id((tx === "sale" ? 5000 : 7000) + n);
async function addUnit(n: number, opts: { rent?: string; sale?: string; dev?: string; ticked?: boolean } = {}) {
  const dev = opts.dev ?? DEV;
  await db.exec(`INSERT INTO properties(id,organization_id,development_id) VALUES('${prop(n)}','${ORG}','${dev}');
    INSERT INTO portal_publications(organization_id,property_id,portal_key,enabled,status,last_error) VALUES('${ORG}','${prop(n)}','storia',${opts.ticked ?? true},'pending','eroare veche'),('${ORG}','${prop(n)}','imobiliare',true,'published',null);
    INSERT INTO storia_development_units VALUES('${unitId(n)}','${dev}','${prop(n)}','${ORG}','sale','uuid-sale-${n}','${opts.sale ?? "published"}');`);
  if (opts.rent) await db.exec(`INSERT INTO storia_development_units VALUES('${unitId(n, "rent")}','${dev}','${prop(n)}','${ORG}','rent','uuid-rent-${n}','${opts.rent}');`);
}
const deselect = async (unit: string) => (await db.query<{ r: boolean }>("SELECT storia_unit_expired_deselect($1) AS r", [unit])).rows[0]?.r;
const tick = async (n: number, portal = "storia") => (await db.query<{ enabled: boolean; status: string; withdraw_reason: string | null; last_error: string | null }>("SELECT enabled,status,withdraw_reason,last_error FROM portal_publications WHERE property_id=$1 AND portal_key=$2", [prop(n), portal])).rows[0];
const notes = async () => (await db.query<{ title: string; body: string; link: string; user_id: string; read_at: string | null }>("SELECT title,body,link,user_id,read_at FROM notifications ORDER BY created_at")).rows;
const remaining = async (dev = DEV) => (await db.query<{ ids: string[] }>("SELECT development_portal_remaining_units($1,'storia')::text[] AS ids", [dev])).rows[0]?.ids ?? [];
const count = async (table: string) => (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]?.n;

describe("EX2 — unitate de ansamblu expirată pe Storia", () => {
  it("scoate bifa cu motivul de la EX1, scrie jurnalul și nu trimite nimic la Storia", async () => {
    await addUnit(1);
    expect(await remaining()).toEqual([]);
    expect(await deselect(unitId(1))).toBe(true);
    expect(await tick(1)).toEqual({ enabled: false, status: "disabled", withdraw_reason: REASON, last_error: null });
    expect(await tick(1, "imobiliare")).toMatchObject({ enabled: true, status: "published" });
    const logs = (await db.query<{ operation: string; success: boolean; external_id: string; portal_response: { reason: string } }>("SELECT operation,success,external_id,portal_response FROM portal_operation_logs")).rows;
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ operation: "expire", success: true, external_id: "uuid-sale-1", portal_response: { reason: REASON, development_id: DEV } });
    const audits = (await db.query<{ action: string; entity_id: string; new_values: Record<string, unknown> }>("SELECT action,entity_id,new_values FROM audit_logs")).rows;
    expect(audits).toEqual([{ action: "storia.expired_deselected", entity_id: prop(1), new_values: { portal: "storia", enabled: false, withdraw_reason: REASON, development_id: DEV } }]);
    // Nicio comandă către Storia sau către alt portal; starea din CRM a unității rămâne aceeași.
    expect(await count("storia_development_jobs")).toBe(0);
    expect(await count("portal_publish_jobs")).toBe(0);
    expect((await db.query<{ status: string }>("SELECT status FROM properties WHERE id=$1", [prop(1)])).rows[0]?.status).toBe("active");
    // Apare la „Reia unitățile rămase” (același selector îl folosește și „Resincronizează toate”).
    expect(await remaining()).toEqual([prop(1)]);
    expect(await notes()).toEqual([{ title: "O unitate din ansamblul Parcul Verde a expirat pe Storia și a fost debifată.", body: REASON, link: `/app/developments/${DEV}?tab=publishing`, user_id: AGENT, read_at: null }]);
    // A doua chemare nu mai găsește bifa și nu mai scrie nimic.
    expect(await deselect(unitId(1))).toBe(false);
    expect(await count("portal_operation_logs")).toBe(1);
    expect(await notes()).toHaveLength(1);
  });

  it("vânzare și închiriere, doar una expirată: bifa rămâne; după a doua se scoate", async () => {
    await addUnit(2, { rent: "published" });
    expect(await deselect(unitId(2))).toBe(false);
    expect(await tick(2)).toMatchObject({ enabled: true, withdraw_reason: null, last_error: "eroare veche" });
    expect(await count("portal_operation_logs")).toBe(0);
    expect(await notes()).toEqual([]);
    await db.exec(`UPDATE storia_development_units SET status='expired' WHERE id='${unitId(2)}'`);
    expect(await deselect(unitId(2, "rent"))).toBe(true);
    expect(await tick(2)).toMatchObject({ enabled: false, withdraw_reason: REASON });
  });

  it("o tranzacție retrasă nu ține bifa; o unitate ștearsă, mutată sau nebifată nu este atinsă", async () => {
    await addUnit(3, { rent: "withdrawn" });
    expect(await deselect(unitId(3))).toBe(true);
    await addUnit(4);
    await db.exec(`UPDATE properties SET deleted_at=now() WHERE id='${prop(4)}'`);
    await addUnit(5);
    await db.exec(`UPDATE properties SET development_id='${OTHER_DEV}' WHERE id='${prop(5)}'`);
    await addUnit(6, { ticked: false });
    for (const n of [4, 5, 6]) expect(await deselect(unitId(n))).toBe(false);
    expect((await tick(4))?.enabled).toBe(true);
    expect((await tick(5))?.enabled).toBe(true);
    expect(await tick(6)).toMatchObject({ enabled: false, withdraw_reason: null });
    expect(await notes()).toHaveLength(1);
  });

  it("200 de unități expirate în aceeași zi: o singură notificare, cu numărul lor", async () => {
    for (let n = 1; n <= 200; n++) await addUnit(n);
    await addUnit(900, { dev: OTHER_DEV });
    for (let n = 1; n <= 19; n++) await deselect(unitId(n));
    expect((await notes()).map((x) => x.title)).toEqual(["19 unități din ansamblul Parcul Verde au expirat pe Storia și au fost debifate."]);
    await db.exec("UPDATE notifications SET read_at=now()");
    for (let n = 20; n <= 200; n++) await deselect(unitId(n));
    await deselect(unitId(900));
    const all = await notes();
    expect(all.map((x) => x.title).sort()).toEqual([
      "200 de unități din ansamblul Parcul Verde au expirat pe Storia și au fost debifate.",
      "O unitate din ansamblul Alt ansamblu a expirat pe Storia și a fost debifată.",
    ]);
    // Notificarea citită redevine necitită când numărul crește.
    expect(all.every((x) => x.read_at === null)).toBe(true);
    expect(await count("portal_operation_logs")).toBe(201);
    expect(await remaining()).toHaveLength(200);
  });

  it("a doua zi pornește o notificare nouă", async () => {
    await addUnit(1);
    await addUnit(2);
    await deselect(unitId(1));
    await db.exec("UPDATE notifications SET created_at=now()-interval '2 days'; UPDATE portal_publications SET withdrawn_at=now()-interval '2 days' WHERE NOT enabled");
    await deselect(unitId(2));
    expect((await notes()).map((x) => x.title)).toEqual([
      "O unitate din ansamblul Parcul Verde a expirat pe Storia și a fost debifată.",
      "O unitate din ansamblul Parcul Verde a expirat pe Storia și a fost debifată.",
    ]);
  });

  it("rebifarea după expirare funcționează și unitatea iese din lista de reluat", async () => {
    await addUnit(1);
    await deselect(unitId(1));
    await db.exec(`UPDATE portal_publications SET enabled=true,status='pending',withdrawn_at=NULL,withdraw_reason=NULL WHERE property_id='${prop(1)}' AND portal_key='storia'`);
    expect(await remaining()).toEqual([]);
    expect(await tick(1)).toMatchObject({ enabled: true, withdraw_reason: null });
  });
});

describe("EX2 — investiție expirată pe Storia", () => {
  const notify = async (dev = DEV) => (await db.query<{ r: boolean }>("SELECT storia_investment_expired_notify($1) AS r", [dev])).rows[0]?.r;
  it("anunță agentul o singură dată pe zi; bifa ansamblului și unitățile rămân neschimbate", async () => {
    await addUnit(1);
    await addUnit(2, { rent: "published" });
    const before = (await db.query("SELECT * FROM storia_development_units ORDER BY id")).rows;
    const ticks = (await db.query("SELECT * FROM portal_publications ORDER BY property_id,portal_key")).rows;
    expect(await notify()).toBe(true);
    expect(await notify()).toBe(false);
    expect(await notes()).toEqual([{ title: "Ansamblul Parcul Verde a expirat pe Storia.", body: "Ansamblul a expirat pe Storia. Bifa lui și unitățile au rămas neschimbate.", link: `/app/developments/${DEV}?tab=publishing`, user_id: AGENT, read_at: null }]);
    expect((await db.query("SELECT * FROM storia_development_units ORDER BY id")).rows).toEqual(before);
    expect((await db.query("SELECT * FROM portal_publications ORDER BY property_id,portal_key")).rows).toEqual(ticks);
    expect((await db.query<{ enabled: boolean }>("SELECT enabled FROM development_portal_selections WHERE development_id=$1", [DEV])).rows).toEqual([{ enabled: true }]);
    expect(await count("portal_operation_logs")).toBe(0);
    expect(await count("storia_development_jobs")).toBe(0);
    // Notificarea ansamblului nu se amestecă cu cea a unităților.
    await deselect(unitId(1));
    expect(await notes()).toHaveLength(2);
  });
  it("fără agent valid nu scrie nimic", async () => {
    await db.exec("DELETE FROM profiles");
    expect(await notify()).toBe(false);
    expect(await notes()).toEqual([]);
  });
});
