import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = id(1), AGENT = id(10), OTHER_AGENT = id(11), OWN = id(20), OTHER = id(21);
async function as(uid: string | null) { await db.exec(`reset role; set test.uid='${uid ?? ""}'; ${uid ? "set role authenticated;" : ""}`); }
async function fails(sql: string, params: unknown[] = []) { let error: unknown = null; try { await db.query(sql, params); } catch (caught) { error = caught; } await as(null); return error; }

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated; create role anon; create role service_role; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    create type app_role as enum('superadmin','agency_admin','agent');
    create table organizations(id uuid primary key);
    create table profiles(id uuid primary key, organization_id uuid);
    create table user_roles(user_id uuid, role app_role, organization_id uuid);
    create table properties(id uuid primary key, organization_id uuid, assigned_to uuid, deleted_at timestamptz);
    create table portal_publications(organization_id uuid, property_id uuid, portal_key text, enabled boolean);
    create table portal_listings(organization_id uuid, property_id uuid, portal_key text, status text);
    create table portal_publish_jobs(organization_id uuid, property_id uuid, portal_key text, operation text, requested_by uuid);
    create table audit_logs(id serial, organization_id uuid, actor_id uuid, action text, entity text, entity_id uuid, old_values jsonb, new_values jsonb, created_by uuid);
    create function current_org() returns uuid language sql stable security definer as $$select organization_id from profiles where id=auth.uid()$$;
    create function has_role(uuid,app_role) returns boolean language sql stable security definer as $$select exists(select 1 from user_roles where user_id=$1 and role=$2)$$;
    create function is_superadmin() returns boolean language sql stable security definer as $$select has_role(auth.uid(),'superadmin')$$;
    create function is_org_admin() returns boolean language sql stable security definer as $$select has_role(auth.uid(),'agency_admin')$$;
    alter table properties enable row level security;
    create policy properties_sel on properties for select to authenticated using (organization_id=current_org() and (is_org_admin() or assigned_to=auth.uid()));
    grant select on properties to authenticated;
    grant usage on schema public to authenticated;
    insert into organizations values('${ORG}');
    insert into profiles values('${AGENT}','${ORG}'),('${OTHER_AGENT}','${ORG}');
    insert into user_roles values('${AGENT}','agent','${ORG}'),('${OTHER_AGENT}','agent','${ORG}');
    insert into properties values('${OWN}','${ORG}','${AGENT}',null),('${OTHER}','${ORG}','${OTHER_AGENT}',null);
    insert into portal_publications values('${ORG}','${OWN}','homezz',true),('${ORG}','${OTHER}','homezz',true);
  `);
  await db.exec(readFileSync("drizzle/migrations/0359_property_portal_texts.sql", "utf8"));
  await db.exec(`
    create function start_portal_contact_updates(_org uuid,_actor uuid,_superadmin boolean,_pairs jsonb) returns text[] language plpgsql security definer as $$
    begin insert into portal_publish_jobs select _org, x.property_id, x.portal_key, 'update', _actor from jsonb_to_recordset(_pairs) x(property_id uuid,portal_key text);
      return array(select x.portal_key from jsonb_to_recordset(_pairs) x(property_id uuid,portal_key text)); end $$;
  `);
  const migration = readFileSync("drizzle/migrations/0360_portal_text_clone_content_updates.sql", "utf8");
  await db.exec(migration.slice(migration.indexOf("CREATE OR REPLACE FUNCTION public.save_property_portal_texts")));
  const activation = readFileSync("drizzle/migrations/0368_portal_text_activation.sql", "utf8");
  await db.exec(activation.slice(0, activation.indexOf("DO $migration$")));
});

describe("drepturile și salvarea textelor pe portal", () => {
  it("agentul nu poate edita proprietatea altui agent, nici direct și nici prin RPC", async () => {
    await as(AGENT);
    expect(await fails("insert into property_portal_texts(organization_id,property_id,portal_key,title) values($1,$2,'homezz','Interzis')", [ORG, OTHER])).toBeTruthy();
    await as(AGENT);
    expect(await fails("select save_property_portal_texts($1,$2)", [OTHER, JSON.stringify([{ portal_key: "homezz", title: "Interzis", description: "" }])])).toBeTruthy();
    expect((await db.query("select count(*)::int n from property_portal_texts")).rows[0]).toEqual({ n: 0 });
  });
  it("textul propriu se salvează cu audit, iar portalul publicat primește update, nu publish", async () => {
    await db.query("insert into portal_listings values($1,$2,'homezz','published')", [ORG, OWN]);
    await as(AGENT);
    const result = await db.query<{ save_property_portal_texts: string[] }>("select save_property_portal_texts($1,$2)", [OWN, JSON.stringify([{ portal_key: "homezz", title: "Titlu HomeZZ", description: "" }])]);
    expect(result.rows[0]?.save_property_portal_texts).toEqual(["homezz"]);
    await as(null);
    expect((await db.query("select title,description,enabled from property_portal_texts")).rows[0]).toEqual({ title: "Titlu HomeZZ", description: null, enabled: true });
    expect((await db.query("select operation from portal_publish_jobs")).rows[0]).toEqual({ operation: "update" });
    expect((await db.query("select action,actor_id from audit_logs")).rows[0]).toEqual({ action: "property_portal_texts.saved", actor_id: AGENT });
  });
  it("debifarea păstrează textul salvat și programează aceeași actualizare de conținut", async () => {
    await as(AGENT);
    const result = await db.query<{ save_property_portal_texts: string[] }>("select save_property_portal_texts($1,$2)", [OWN, JSON.stringify([{ portal_key: "homezz", title: "Titlu păstrat", description: "Descriere păstrată", enabled: false }])]);
    expect(result.rows[0]?.save_property_portal_texts).toEqual(["homezz"]);
    await as(null);
    expect((await db.query("select title,description,enabled from property_portal_texts")).rows[0]).toEqual({ title: "Titlu păstrat", description: "Descriere păstrată", enabled: false });
  });
});
