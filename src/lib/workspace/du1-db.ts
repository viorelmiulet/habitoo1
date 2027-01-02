/**
 * DU1 — baza de probă pentru cele două spații ale contului dual: PostgreSQL local (PGlite) cu tabelele de care au
 * nevoie regulile de acces, cu funcțiile de rol și politicile reale dinaintea DU1 (`du1-before.json`) și, peste ele,
 * migrarea reală. Două agenții inventate; nicio dată reală.
 */
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";

import before from "./du1-before.json";

export const ORG_A = "aaaaaaaa-0000-4000-8000-00000000000a";
export const ORG_B = "aaaaaaaa-0000-4000-8000-00000000000b";
/** Administrator al agenției A și administrator de platformă. */
export const DUAL = "bbbbbbbb-0000-4000-8000-0000000000d0";
/** Administrator de platformă fără agenție, ca cel de azi. */
export const PLATFORM = "bbbbbbbb-0000-4000-8000-0000000000f0";
export const ADMIN_A = "bbbbbbbb-0000-4000-8000-0000000000a1";
export const AGENT_A = "bbbbbbbb-0000-4000-8000-0000000000a2";
export const ADMIN_B = "bbbbbbbb-0000-4000-8000-0000000000b1";
export const AGENT_B = "bbbbbbbb-0000-4000-8000-0000000000b2";

export const session = (n: number) => `cccccccc-0000-4000-8000-${String(n).padStart(12, "0")}`;

const SCHEMA = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
  CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid $$;
  CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role' $$;
  GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;
  CREATE TYPE app_role AS ENUM ('superadmin','agency_admin','agent');
  CREATE TYPE org_status AS ENUM ('active','trial','suspended','cancelled','pending_approval');
  CREATE TABLE organizations(id uuid PRIMARY KEY, name text, status org_status DEFAULT 'active', archived_at timestamptz);
  CREATE TABLE profiles(id uuid PRIMARY KEY, organization_id uuid, full_name text, is_active boolean DEFAULT true);
  CREATE TABLE user_roles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, organization_id uuid, role app_role NOT NULL);
  CREATE TABLE account_deletion_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, status text);
  CREATE TABLE properties(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, title text, assigned_to uuid, created_by uuid, deleted_at timestamptz);
  CREATE TABLE leads(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, name text, assigned_to uuid, created_by uuid, deleted_at timestamptz);
  CREATE TABLE contacts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, full_name text, assigned_to uuid);
  CREATE TABLE contracts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, title text, created_by uuid, assigned_to uuid, deleted_at timestamptz);
  CREATE TABLE portal_publications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, property_id uuid, portal_key text, enabled boolean DEFAULT true);
  CREATE TABLE portal_publish_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, property_id uuid, portal_key text);
  CREATE TABLE portal_bulk_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, created_by uuid);
  CREATE TABLE portal_bulk_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), job_id uuid NOT NULL, property_id uuid);
  CREATE TABLE notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, user_id uuid NOT NULL, title text, link text, read_at timestamptz);
  CREATE TABLE storia_promotion_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, requested_by uuid);
  CREATE TABLE audit_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, actor_id uuid, action text, entity text, entity_id uuid, new_values jsonb, created_by uuid);
`;

export const TABLES = ["organizations", "profiles", "user_roles", "properties", "leads", "contacts", "contracts", "portal_publications", "portal_publish_jobs", "portal_bulk_jobs", "portal_bulk_items", "notifications", "audit_logs"] as const;

const SEED = `
  INSERT INTO organizations(id, name) VALUES ('${ORG_A}', 'Agenția Exemplu A'), ('${ORG_B}', 'Agenția Exemplu B');
  INSERT INTO profiles(id, organization_id, full_name) VALUES
    ('${DUAL}', '${ORG_A}', 'Dana Dual'), ('${PLATFORM}', NULL, 'Petre Platformă'), ('${ADMIN_A}', '${ORG_A}', 'Ana Admin'),
    ('${AGENT_A}', '${ORG_A}', 'Alin Agent'), ('${ADMIN_B}', '${ORG_B}', 'Bogdan Admin'), ('${AGENT_B}', '${ORG_B}', 'Bianca Agent');
  INSERT INTO user_roles(user_id, organization_id, role) VALUES
    ('${DUAL}', '${ORG_A}', 'agency_admin'), ('${DUAL}', NULL, 'superadmin'), ('${PLATFORM}', NULL, 'superadmin'),
    ('${ADMIN_A}', '${ORG_A}', 'agency_admin'), ('${AGENT_A}', '${ORG_A}', 'agent'), ('${ADMIN_B}', '${ORG_B}', 'agency_admin'), ('${AGENT_B}', '${ORG_B}', 'agent');
  INSERT INTO properties(id, organization_id, title, assigned_to, created_by) VALUES
    ('dddddddd-0000-4000-8000-0000000000a1', '${ORG_A}', 'Apartament exemplu A1', '${AGENT_A}', '${AGENT_A}'),
    ('dddddddd-0000-4000-8000-0000000000a2', '${ORG_A}', 'Casă exemplu A2', '${ADMIN_A}', '${ADMIN_A}'),
    ('dddddddd-0000-4000-8000-0000000000b1', '${ORG_B}', 'Apartament exemplu B1', '${AGENT_B}', '${AGENT_B}'),
    ('dddddddd-0000-4000-8000-0000000000b2', '${ORG_B}', 'Teren exemplu B2', '${ADMIN_B}', '${ADMIN_B}');
  INSERT INTO leads(organization_id, name, assigned_to, created_by) VALUES ('${ORG_A}', 'Lead exemplu A', '${AGENT_A}', '${AGENT_A}'), ('${ORG_B}', 'Lead exemplu B', '${AGENT_B}', '${AGENT_B}');
  INSERT INTO contacts(organization_id, full_name, assigned_to) VALUES ('${ORG_A}', 'Client exemplu A', '${AGENT_A}'), ('${ORG_B}', 'Client exemplu B', '${AGENT_B}');
  INSERT INTO contracts(organization_id, title, created_by, assigned_to) VALUES ('${ORG_A}', 'Contract exemplu A', '${AGENT_A}', '${AGENT_A}'), ('${ORG_B}', 'Contract exemplu B', '${AGENT_B}', '${AGENT_B}');
  INSERT INTO portal_publications(organization_id, property_id, portal_key) VALUES
    ('${ORG_A}', 'dddddddd-0000-4000-8000-0000000000a1', 'portal-exemplu'), ('${ORG_B}', 'dddddddd-0000-4000-8000-0000000000b1', 'portal-exemplu');
  INSERT INTO portal_publish_jobs(organization_id, property_id, portal_key) VALUES
    ('${ORG_A}', 'dddddddd-0000-4000-8000-0000000000a1', 'portal-exemplu'), ('${ORG_B}', 'dddddddd-0000-4000-8000-0000000000b1', 'portal-exemplu');
  INSERT INTO portal_bulk_jobs(id, organization_id, created_by) VALUES
    ('eeeeeeee-0000-4000-8000-00000000000a', '${ORG_A}', '${ADMIN_A}'), ('eeeeeeee-0000-4000-8000-00000000000b', '${ORG_B}', '${ADMIN_B}');
  INSERT INTO portal_bulk_items(job_id, property_id) VALUES
    ('eeeeeeee-0000-4000-8000-00000000000a', 'dddddddd-0000-4000-8000-0000000000a1'), ('eeeeeeee-0000-4000-8000-00000000000b', 'dddddddd-0000-4000-8000-0000000000b1');
  INSERT INTO notifications(organization_id, user_id, title, link) VALUES
    ('${ORG_A}', '${DUAL}', 'Lead nou', '/app/leads'), (NULL, '${DUAL}', 'Cerere abonament: Agenția Exemplu B', '/superadmin/cereri-abonament'),
    (NULL, '${PLATFORM}', 'Cerere abonament: Agenția Exemplu B', '/superadmin/cereri-abonament'), (NULL, '${PLATFORM}', 'Fără legătură', NULL),
    ('${ORG_A}', '${ADMIN_A}', 'Lead nou', '/app/leads');
  INSERT INTO audit_logs(organization_id, actor_id, action) VALUES ('${ORG_A}', '${ADMIN_A}', 'exemplu.a'), ('${ORG_B}', '${ADMIN_B}', 'exemplu.b');
`;

type Policy = { table: string; name: string; cmd: string; permissive: string; roles: string; qual: string | null; check: string | null };

export const migrationFile = () => {
  const name = readdirSync("drizzle/migrations").find((file) => /_du1_workspaces\.sql$/.test(file));
  if (!name) throw new Error("Migrarea DU1 lipsește din drizzle/migrations.");
  return `drizzle/migrations/${name}`;
};
export const migrationSql = () => readFileSync(process.env["DU1_SQL"] ?? migrationFile(), "utf8").replaceAll("--> statement-breakpoint", "");

/** Baza dinaintea DU1: tabelele, funcțiile de rol reale și politicile reale. */
export async function baseDb(): Promise<PGlite> {
  const pg = new PGlite();
  await pg.exec(SCHEMA);
  for (const fn of before.functions) await pg.exec(fn);
  for (const table of TABLES) {
    await pg.exec(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY; GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO authenticated; GRANT ALL ON ${table} TO service_role;`);
  }
  for (const p of before.policies as Policy[]) {
    const to = p.roles === "public" ? "PUBLIC" : p.roles;
    await pg.exec(`CREATE POLICY "${p.name}" ON ${p.table} AS ${p.permissive} FOR ${p.cmd} TO ${to}${p.qual ? ` USING (${p.qual})` : ""}${p.check ? ` WITH CHECK (${p.check})` : ""};`);
  }
  await pg.exec(SEED);
  return pg;
}

export async function applyDu1(pg: PGlite): Promise<void> {
  await pg.exec(migrationSql());
}

export type Caller = { user: string; session?: string | null; role?: "authenticated" | "service_role"; headers?: Record<string, string> };

/** Rulează ca un cont conectat, cu tokenul sesiunii lui, sau ca serverul cu cheia de serviciu. */
export async function as<T>(pg: PGlite, caller: Caller | null, run: (q: <R = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<R[]>) => Promise<T>): Promise<T> {
  const role = caller?.role ?? "authenticated";
  const claims = caller ? { role, ...(role === "authenticated" ? { sub: caller.user, ...(caller.session === null ? {} : { session_id: caller.session ?? session(1) }) } : {}) } : { role: "service_role" };
  await pg.query("SELECT set_config('request.jwt.claims', $1, false), set_config('request.headers', $2, false)", [JSON.stringify(claims), JSON.stringify(caller?.headers ?? {})]);
  await pg.exec(`SET ROLE ${caller ? role : "service_role"}`);
  try {
    return await run(async (sql, params) => (await pg.query(sql, params as never[])).rows as never[]);
  } finally {
    await pg.exec("RESET ROLE");
    await pg.query("SELECT set_config('request.jwt.claims', '', false), set_config('request.headers', '', false)");
  }
}

/** Ce vede un cont: numărul de rânduri din fiecare tabelă, plus răspunsurile funcțiilor de rol. */
export async function sight(pg: PGlite, caller: Caller): Promise<Record<string, unknown>> {
  return as(pg, caller, async (q) => {
    const out: Record<string, unknown> = {};
    for (const table of TABLES) out[table] = Number((await q<{ n: string }>(`SELECT count(*) n FROM ${table}`))[0]!.n);
    const [roles] = await q<Record<string, unknown>>("SELECT is_superadmin() superadmin, is_org_admin() org_admin, has_role(auth.uid(), 'superadmin') has_super, has_role(auth.uid(), 'agency_admin') has_admin, current_org() org");
    return { ...out, ...roles };
  });
}
