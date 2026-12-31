import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// IP2 — regulile din baza de date, pe o bază de probă cu date inventate: nimic real nu este atins.
const ORG = "aaaaaaaa-0000-4000-8000-000000000001";
const SOLO = "aaaaaaaa-0000-4000-8000-000000000002";
const ADMIN = "bbbbbbbb-0000-4000-8000-000000000001";
const AGENT = "bbbbbbbb-0000-4000-8000-000000000002";
const COLLEAGUE = "bbbbbbbb-0000-4000-8000-000000000003";
const SOLE = "bbbbbbbb-0000-4000-8000-000000000004";
const SOLO_AGENT = "bbbbbbbb-0000-4000-8000-000000000005";
const PLATFORM = "bbbbbbbb-0000-4000-8000-000000000009";
const REQ = (n: number) => `cccccccc-0000-4000-8000-00000000000${n}`;

let db: PGlite;
const as = (uid: string | null) => db.exec(`SELECT set_config('test.uid', '${uid ?? ""}', false)`);
const one = async <T,>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0] as T;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE TYPE public.org_status AS ENUM ('active','suspended','cancelled','pending_approval');
    CREATE TABLE organizations(id uuid PRIMARY KEY, name text, status public.org_status NOT NULL DEFAULT 'active', suspended_reason text, archived_at timestamptz);
    CREATE TABLE profiles(id uuid PRIMARY KEY, full_name text, email text, organization_id uuid, is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz);
    CREATE TABLE user_roles(user_id uuid, role text, organization_id uuid);
    CREATE TABLE audit_logs(organization_id uuid, actor_id uuid, action text, entity text, entity_id uuid, old_values jsonb, new_values jsonb, created_by uuid);
    CREATE TABLE properties(id serial PRIMARY KEY, organization_id uuid, assigned_to uuid, published boolean);
    CREATE TABLE leads(id serial PRIMARY KEY, organization_id uuid, assigned_to uuid);
    CREATE TABLE contacts(id serial PRIMARY KEY, organization_id uuid, assigned_to uuid);
    CREATE TABLE contracts(id serial PRIMARY KEY, organization_id uuid, assigned_to uuid, created_by uuid);
    CREATE FUNCTION is_superadmin() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role = 'superadmin') $$;
  `);
  await db.exec(readFileSync("drizzle/migrations/0473_ip2_ai_consent_account_self_deletion.sql", "utf8"));
}, 30000);
afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await as(null);
  await db.exec(`
    TRUNCATE account_deletion_requests, ai_consents, audit_logs, properties, leads, contacts, contracts, user_roles, profiles, organizations, auth.users;
    INSERT INTO auth.users SELECT unnest(ARRAY['${ADMIN}','${AGENT}','${COLLEAGUE}','${SOLE}','${SOLO_AGENT}','${PLATFORM}']::uuid[]);
    INSERT INTO organizations(id, name) VALUES ('${ORG}', 'Agenția Exemplu'), ('${SOLO}', 'Agenția Singură');
    INSERT INTO profiles(id, full_name, email, organization_id, created_at) VALUES
      ('${ADMIN}', 'Admin Exemplu', 'admin@agentie-exemplu.test', '${ORG}', '2026-01-01'),
      ('${AGENT}', 'Ana Exemplu', 'ana@agentie-exemplu.test', '${ORG}', '2026-02-01'),
      ('${COLLEAGUE}', 'Dan Exemplu', 'dan@agentie-exemplu.test', '${ORG}', '2026-03-01'),
      ('${SOLE}', 'Ion Singur', 'ion@agentie-singura.test', '${SOLO}', '2026-01-01'),
      ('${SOLO_AGENT}', 'Eva Singură', 'eva@agentie-singura.test', '${SOLO}', '2026-02-01'),
      ('${PLATFORM}', 'Platformă Exemplu', 'platforma@exemplu.test', NULL, '2026-01-01');
    INSERT INTO user_roles VALUES ('${ADMIN}', 'agency_admin', '${ORG}'), ('${AGENT}', 'agent', '${ORG}'), ('${COLLEAGUE}', 'agent', '${ORG}'),
      ('${SOLE}', 'agency_admin', '${SOLO}'), ('${SOLO_AGENT}', 'agent', '${SOLO}'), ('${PLATFORM}', 'superadmin', NULL);
    INSERT INTO properties(organization_id, assigned_to, published) VALUES ('${ORG}', '${AGENT}', true), ('${ORG}', '${AGENT}', true), ('${ORG}', '${COLLEAGUE}', true);
    INSERT INTO leads(organization_id, assigned_to) VALUES ('${ORG}', '${AGENT}');
    INSERT INTO contacts(organization_id, assigned_to) VALUES ('${ORG}', '${AGENT}');
    INSERT INTO contracts(organization_id, assigned_to, created_by) VALUES ('${ORG}', '${AGENT}', '${AGENT}'), ('${ORG}', '${COLLEAGUE}', '${COLLEAGUE}');
  `);
});

const open = (id: string, user: string, kind: string) => db.query("SELECT (account_self_deletion_open($1, $2, $3, 29, 30)).*", [id, user, kind]);
const currentOrg = async (uid: string) => {
  await as(uid);
  const row = await one<{ org: string | null }>("SELECT current_org() AS org");
  await as(null);
  return row.org;
};

describe("IP2 — cererea de ștergere în baza de date", () => {
  it("felul cererii: agent, singurul administrator, administratorul platformei", async () => {
    const kind = async (user: string) => (await one<{ k: string }>("SELECT account_self_deletion_kind($1) AS k", [user])).k;
    expect(await kind(AGENT)).toBe("agent");
    // Un administrator cu un alt administrator activ pleacă la fel ca un agent.
    await db.exec(`INSERT INTO user_roles VALUES ('${COLLEAGUE}', 'agency_admin', '${ORG}')`);
    expect(await kind(ADMIN)).toBe("agent");
    await db.exec(`UPDATE profiles SET is_active = false WHERE id = '${COLLEAGUE}'`);
    expect(await kind(ADMIN)).toBe("sole_admin");
    expect(await kind(SOLE)).toBe("sole_admin");
    expect(await kind(PLATFORM)).toBe("platform_admin");
  });

  it("accesul se închide imediat: contul nu mai are agenție pentru nicio regulă, colegii rămân neatinși", async () => {
    expect(await currentOrg(AGENT)).toBe(ORG);
    await open(REQ(1), AGENT, "agent");
    expect(await currentOrg(AGENT)).toBeNull();
    expect(await currentOrg(COLLEAGUE)).toBe(ORG);
    expect(await currentOrg(ADMIN)).toBe(ORG);
    expect(await one("SELECT is_active FROM profiles WHERE id = $1", [AGENT])).toEqual({ is_active: false });
    expect(await one("SELECT status::text, suspended_reason FROM organizations WHERE id = $1", [ORG])).toEqual({ status: "active", suspended_reason: null });
    const row = await one<{ kind: string; status: string; days: number; start: number }>(
      "SELECT kind, status, round(extract(epoch FROM deadline_at - requested_at) / 86400)::int AS days, round(extract(epoch FROM execute_after - requested_at) / 86400)::int AS start FROM account_deletion_requests WHERE id = $1",
      [REQ(1)],
    );
    expect(row).toEqual({ kind: "agent", status: "pending", days: 30, start: 29 });
    expect(await one("SELECT action, actor_id FROM audit_logs")).toEqual({ action: "account.self_deletion_requested", actor_id: AGENT });
  });

  it("datele agenției rămân: nimic nu se șterge, nu se mută și nu se retrage la cerere", async () => {
    const before = await db.query("SELECT 'p' t, id, assigned_to, published::text x FROM properties UNION ALL SELECT 'l', id, assigned_to, '' FROM leads UNION ALL SELECT 'c', id, assigned_to, '' FROM contacts UNION ALL SELECT 'k', id, assigned_to, '' FROM contracts ORDER BY 1, 2");
    await open(REQ(1), AGENT, "agent");
    const after = await db.query("SELECT 'p' t, id, assigned_to, published::text x FROM properties UNION ALL SELECT 'l', id, assigned_to, '' FROM leads UNION ALL SELECT 'c', id, assigned_to, '' FROM contacts UNION ALL SELECT 'k', id, assigned_to, '' FROM contracts ORDER BY 1, 2");
    expect(after.rows).toEqual(before.rows);
    expect(after.rows).toHaveLength(7);
  });

  it("aceeași cerere trimisă din nou nu deschide a doua", async () => {
    await open(REQ(1), AGENT, "agent");
    const again = await open(REQ(2), AGENT, "agent");
    expect((again.rows[0] as { id: string }).id).toBe(REQ(1));
    expect(await one("SELECT count(*)::int n FROM account_deletion_requests")).toEqual({ n: 1 });
  });

  it("singurul administrator închide toată agenția; fără confirmarea lui, cererea nu trece drept cerere de agent", async () => {
    await expect(open(REQ(1), SOLE, "agent")).rejects.toThrow("SELF_DELETE:changed");
    expect(await one("SELECT count(*)::int n FROM account_deletion_requests")).toEqual({ n: 0 });
    await open(REQ(1), SOLE, "sole_admin");
    expect(await one("SELECT status::text, suspended_reason FROM organizations WHERE id = $1", [SOLO])).toEqual({ status: "suspended", suspended_reason: "account_deletion_requested" });
    // Și agentul agenției pierde accesul; cealaltă agenție nu.
    expect(await currentOrg(SOLO_AGENT)).toBeNull();
    expect(await currentOrg(ADMIN)).toBe(ORG);
    expect(await one("SELECT kind, previous_org_status FROM account_deletion_requests")).toEqual({ kind: "sole_admin", previous_org_status: "active" });
  });

  it("administratorul platformei și un agent fără administrator activ sunt refuzați", async () => {
    await expect(open(REQ(1), PLATFORM, "agent")).rejects.toThrow("SELF_DELETE:platform_admin");
    await db.exec(`UPDATE profiles SET is_active = false WHERE id = '${ADMIN}'`);
    await expect(open(REQ(1), AGENT, "agent")).rejects.toThrow("SELF_DELETE:no_admin");
    expect(await one("SELECT count(*)::int n FROM account_deletion_requests")).toEqual({ n: 0 });
    expect(await one("SELECT is_active FROM profiles WHERE id = $1", [AGENT])).toEqual({ is_active: true });
  });
});

describe("IP2 — execuția la termen și anularea", () => {
  const claim = async (id: string) => (await one<{ id: string | null }>("SELECT (account_self_deletion_claim($1, $2)).id", [id, ADMIN])).id;

  it("înainte de termen nu se execută; la termen, contractele agentului trec la administrator", async () => {
    await open(REQ(1), AGENT, "agent");
    expect(await claim(REQ(1))).toBeNull();
    await db.exec("UPDATE account_deletion_requests SET execute_after = now() - interval '1 minute'");
    expect(await one<{ heir: string }>("SELECT account_self_deletion_heir($1) AS heir", [AGENT])).toEqual({ heir: ADMIN });
    expect(await claim(REQ(1))).toBe(REQ(1));
    expect(await one("SELECT status FROM account_deletion_requests")).toEqual({ status: "executing" });
    expect((await db.query("SELECT assigned_to, created_by FROM contracts ORDER BY id")).rows).toEqual([
      { assigned_to: ADMIN, created_by: AGENT },
      { assigned_to: COLLEAGUE, created_by: COLLEAGUE },
    ]);
    // A doua luare în lucru nu găsește nimic.
    expect(await claim(REQ(1))).toBeNull();
  });

  it("cererea anulată nu se mai execută, iar contul este din nou activ", async () => {
    await open(REQ(1), AGENT, "agent");
    await expect(db.query("SELECT account_self_deletion_cancel($1, $2, 'la cerere')", [REQ(1), AGENT])).rejects.toThrow("doar un superadmin");
    await db.query("SELECT account_self_deletion_cancel($1, $2, 'la cererea omului')", [REQ(1), PLATFORM]);
    await db.exec("UPDATE account_deletion_requests SET execute_after = now() - interval '1 minute'");
    expect(await claim(REQ(1))).toBeNull();
    expect(await one("SELECT status, cancelled_by, cancel_note FROM account_deletion_requests")).toEqual({ status: "cancelled", cancelled_by: PLATFORM, cancel_note: "la cererea omului" });
    expect(await one("SELECT is_active FROM profiles WHERE id = $1", [AGENT])).toEqual({ is_active: true });
    expect(await currentOrg(AGENT)).toBe(ORG);
    expect((await db.query("SELECT assigned_to FROM contracts ORDER BY id")).rows[0]).toEqual({ assigned_to: AGENT });
  });

  it("cererea singurului administrator nu se execută niciodată automat; anularea repornește agenția", async () => {
    await open(REQ(1), SOLE, "sole_admin");
    await db.exec("UPDATE account_deletion_requests SET execute_after = now() - interval '1 day'");
    expect(await claim(REQ(1))).toBeNull();
    expect(await one("SELECT status FROM account_deletion_requests")).toEqual({ status: "pending" });
    await db.query("SELECT account_self_deletion_cancel($1, $2, NULL)", [REQ(1), PLATFORM]);
    expect(await one("SELECT status::text, suspended_reason FROM organizations WHERE id = $1", [SOLO])).toEqual({ status: "active", suspended_reason: null });
    expect(await currentOrg(SOLO_AGENT)).toBe(SOLO);
  });

  it("o cerere începută nu mai poate fi anulată", async () => {
    await open(REQ(1), AGENT, "agent");
    await db.exec("UPDATE account_deletion_requests SET execute_after = now() - interval '1 minute'");
    await claim(REQ(1));
    await expect(db.query("SELECT account_self_deletion_cancel($1, $2, NULL)", [REQ(1), PLATFORM])).rejects.toThrow("nu mai poate fi anulată");
  });

  it("un administrator care își șterge el însuși contul nu este ales să preia datele", async () => {
    await db.exec(`INSERT INTO user_roles VALUES ('${COLLEAGUE}', 'agency_admin', '${ORG}')`);
    await open(REQ(1), ADMIN, "agent");
    expect(await one<{ heir: string }>("SELECT account_self_deletion_heir($1) AS heir", [AGENT])).toEqual({ heir: COLLEAGUE });
  });
});

describe("IP2 — acordul pentru AI în baza de date", () => {
  it("se ține pe utilizator, cu versiunea textului și data; retragerea păstrează data acceptului", async () => {
    await as(AGENT);
    await db.query("SELECT ai_consent_set('2026-12-31', true)");
    const given = await one<{ version: string; accepted: boolean; withdrawn: boolean }>("SELECT version, accepted_at IS NOT NULL AS accepted, withdrawn_at IS NOT NULL AS withdrawn FROM ai_consents WHERE user_id = $1", [AGENT]);
    expect(given).toEqual({ version: "2026-12-31", accepted: true, withdrawn: false });
    await db.query("SELECT ai_consent_set('2026-12-31', false)");
    expect(await one("SELECT version, accepted_at IS NOT NULL AS accepted, withdrawn_at IS NOT NULL AS withdrawn FROM ai_consents WHERE user_id = $1", [AGENT])).toEqual({ version: "2026-12-31", accepted: true, withdrawn: true });
    await as(null);
    expect((await db.query("SELECT action, actor_id, new_values->>'version' v FROM audit_logs ORDER BY action")).rows).toEqual([
      { action: "ai_consent.accepted", actor_id: AGENT, v: "2026-12-31" },
      { action: "ai_consent.withdrawn", actor_id: AGENT, v: "2026-12-31" },
    ]);
    // Colegul nu are niciun acord: al fiecăruia este separat.
    expect(await one("SELECT count(*)::int n FROM ai_consents WHERE user_id = $1", [COLLEAGUE])).toEqual({ n: 0 });
  });

  it("fără sesiune nu se scrie nimic", async () => {
    await expect(db.query("SELECT ai_consent_set('2026-12-31', true)")).rejects.toThrow("Conectează-te din nou.");
    expect(await one("SELECT count(*)::int n FROM ai_consents")).toEqual({ n: 0 });
  });
});
