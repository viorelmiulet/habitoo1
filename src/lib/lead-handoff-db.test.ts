/**
 * LH1 — predarea unui lead, pe migrarea reală într-o bază de date locală (PGlite),
 * cu definițiile reale ale `current_org()` / `is_org_admin()` și politicile reale de pe `leads`.
 */
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = id(1), OTHER_ORG = id(2);
const ADMIN = id(10), ANA = id(11), BOGDAN = id(12), INACTIV = id(13), STRAIN = id(20);
const L_ANA = id(100), L_BOGDAN = id(101), L_LIBER_ANA = id(102), L_STERS = id(103), L_STRAIN = id(104);
const as = (uid: string | null, role = "authenticated") =>
  db.exec(uid === null && role === "authenticated" ? "reset role; set test.uid='';" : `reset role; set test.uid='${uid ?? ""}'; set role ${role};`);
const handoff = async (uid: string | null, lead: string, to: string, role = "authenticated") => {
  await as(uid, role);
  try { return (await db.query<{ r: string }>("select handoff_lead($1, $2) as r", [lead, to])).rows[0]!.r; }
  finally { await as(null); }
};
const owner = async (lead: string) => (await db.query<{ assigned_to: string | null; updated_by: string | null }>("select assigned_to, updated_by from leads where id=$1", [lead])).rows[0]!;
const events = async () => (await db.query("select lead_id, from_stage, to_stage, note, actor_id from lead_events")).rows;
const notifs = async () => (await db.query("select organization_id, user_id, type, title, body, link from notifications")).rows;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
create role authenticated; create role anon; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create type org_status as enum ('active','trial','suspended','cancelled','pending_approval');
create type app_role as enum ('superadmin','agency_admin','agent');
create type lead_stage as enum ('new','contacted','qualified','viewing','offer','negotiation','transaction','won','lost');
create table organizations(id uuid primary key, status org_status default 'active', archived_at timestamptz);
create table profiles(id uuid primary key, organization_id uuid, full_name text not null default '', is_active boolean not null default true);
create table user_roles(user_id uuid, organization_id uuid, role app_role);
create table leads(id uuid primary key, organization_id uuid not null, name text not null default '', stage lead_stage not null default 'new',
  assigned_to uuid, created_by uuid, updated_by uuid, deleted_at timestamptz);
create table lead_events(id uuid primary key default gen_random_uuid(), organization_id uuid not null, lead_id uuid not null,
  from_stage lead_stage, to_stage lead_stage not null, note text, actor_id uuid);
create table notifications(id uuid primary key default gen_random_uuid(), organization_id uuid, user_id uuid not null, type text not null default 'info',
  title text not null, body text, link text, created_by uuid);
-- Definițiile reale din baza de date.
create function is_superadmin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'superadmin') $$;
create function current_org() returns uuid language sql stable security definer set search_path to 'public' as $$
  select p.organization_id from public.profiles p join public.organizations o on o.id = p.organization_id
   where p.id = auth.uid() and o.status not in ('suspended','cancelled','pending_approval') and o.archived_at is null $$;
create function is_org_admin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and (role = 'superadmin' or (role = 'agency_admin' and organization_id = public.current_org()))) $$;
grant usage on schema auth to authenticated, anon;
grant select, update on leads to authenticated;
alter table leads enable row level security; alter table lead_events enable row level security; alter table notifications enable row level security;
create policy leads_sel on leads for select using (is_superadmin() or (deleted_at is null and organization_id = current_org()
  and (is_org_admin() or assigned_to = auth.uid() or (assigned_to is null and created_by = auth.uid()))));`);
  const migration = (suffix: string) => readFileSync(`drizzle/migrations/${readdirSync("drizzle/migrations").find((f) => f.endsWith(suffix))}`, "utf8").replaceAll("--> statement-breakpoint", "");
  await db.exec(migration("_ls1_leads_update_visibility.sql"));
  await db.exec(migration("_lh1_lead_handoff.sql"));
});
afterAll(async () => db.close());

beforeEach(async () => {
  await as(null);
  await db.exec(`
delete from notifications; delete from lead_events; delete from leads; delete from user_roles; delete from profiles; delete from organizations;
insert into organizations(id) values ('${ORG}'), ('${OTHER_ORG}');
insert into profiles(id, organization_id, full_name, is_active) values
  ('${ADMIN}', '${ORG}', 'Admin Popescu', true), ('${ANA}', '${ORG}', 'Ana Ionescu', true), ('${BOGDAN}', '${ORG}', 'Bogdan Radu', true),
  ('${INACTIV}', '${ORG}', 'Coleg Inactiv', false), ('${STRAIN}', '${OTHER_ORG}', 'Agent Străin', true);
insert into user_roles values ('${ADMIN}', '${ORG}', 'agency_admin'), ('${ANA}', '${ORG}', 'agent'), ('${BOGDAN}', '${ORG}', 'agent'),
  ('${INACTIV}', '${ORG}', 'agent'), ('${STRAIN}', '${OTHER_ORG}', 'agent');
insert into leads(id, organization_id, name, stage, assigned_to, created_by, deleted_at) values
  ('${L_ANA}', '${ORG}', 'Maria Client', 'viewing', '${ANA}', '${ADMIN}', null),
  ('${L_BOGDAN}', '${ORG}', 'Lead Bogdan', 'new', '${BOGDAN}', '${BOGDAN}', null),
  ('${L_LIBER_ANA}', '${ORG}', 'Neasignat', 'new', null, '${ANA}', null),
  ('${L_STERS}', '${ORG}', 'Șters', 'new', '${ANA}', '${ANA}', now()),
  ('${L_STRAIN}', '${OTHER_ORG}', 'Din altă agenție', 'new', '${STRAIN}', '${STRAIN}', null);`);
});

it("un agent își predă lead-ul unui coleg activ: agent nou, istoric și notificare", async () => {
  expect(await handoff(ANA, L_ANA, BOGDAN)).toBe(BOGDAN);
  expect(await owner(L_ANA)).toEqual({ assigned_to: BOGDAN, updated_by: ANA });
  expect(await events()).toEqual([{ lead_id: L_ANA, from_stage: "viewing", to_stage: "viewing", note: "Predat de Ana Ionescu către Bogdan Radu.", actor_id: ANA }]);
  expect(await notifs()).toEqual([{ organization_id: ORG, user_id: BOGDAN, type: "lead", title: "Ți-a fost predat un lead", body: "Maria Client — predat de Ana Ionescu.", link: `/app/leads?lead=${L_ANA}` }]);
  // După predare, lead-ul nu mai e vizibil celui care l-a predat, dar e vizibil colegului.
  await as(ANA);
  expect((await db.query("select id from leads where id=$1", [L_ANA])).rows).toEqual([]);
  await as(BOGDAN);
  expect((await db.query("select id from leads where id=$1", [L_ANA])).rows).toEqual([{ id: L_ANA }]);
  await as(null);
});

it("aceeași schimbare făcută direct de agent rămâne refuzată de RLS", async () => {
  await as(ANA);
  await expect(db.query("update leads set assigned_to=$1 where id=$2", [BOGDAN, L_ANA])).rejects.toThrow(/row-level security/);
  await as(null);
});

it("un agent predă și un lead neasignat creat de el", async () => {
  expect(await handoff(ANA, L_LIBER_ANA, BOGDAN)).toBe(BOGDAN);
  expect((await owner(L_LIBER_ANA)).assigned_to).toBe(BOGDAN);
});

it("predarea către un coleg inactiv, din altă agenție sau inexistent este refuzată", async () => {
  for (const to of [INACTIV, STRAIN, id(999)]) {
    await expect(handoff(ANA, L_ANA, to)).rejects.toThrow("Colegul ales nu este activ în agenție.");
  }
  expect((await owner(L_ANA)).assigned_to).toBe(ANA);
  expect(await events()).toEqual([]);
  expect(await notifs()).toEqual([]);
});

it("un agent nu poate preda lead-ul altui agent, un lead șters sau unul din altă agenție", async () => {
  for (const lead of [L_BOGDAN, L_STERS, L_STRAIN, id(998)]) {
    await expect(handoff(ANA, lead, ANA)).rejects.toThrow("Nu poți preda acest lead.");
  }
  expect((await owner(L_BOGDAN)).assigned_to).toBe(BOGDAN);
  expect(await events()).toEqual([]);
});

it("adminul poate preda orice lead din agenție, dar nu din altă agenție", async () => {
  expect(await handoff(ADMIN, L_BOGDAN, ANA)).toBe(ANA);
  expect(await owner(L_BOGDAN)).toEqual({ assigned_to: ANA, updated_by: ADMIN });
  await expect(handoff(ADMIN, L_STRAIN, ANA)).rejects.toThrow("Nu poți preda acest lead.");
});

it("predarea către agentul actual nu face nimic; predarea către sine nu trimite notificare", async () => {
  expect(await handoff(ANA, L_ANA, ANA)).toBe(ANA);
  expect(await events()).toEqual([]);
  expect(await handoff(ANA, L_LIBER_ANA, ANA)).toBe(ANA);
  expect((await owner(L_LIBER_ANA)).assigned_to).toBe(ANA);
  expect(await events()).toHaveLength(1);
  expect(await notifs()).toEqual([]);
});

it("fără autentificare, fără agenție activă sau ca anonim, funcția refuză", async () => {
  await expect(handoff(null, L_ANA, BOGDAN, "authenticated")).rejects.toThrow("Trebuie să fii autentificat într-o agenție activă.");
  await db.exec(`update organizations set status='suspended' where id='${ORG}'`);
  await expect(handoff(ANA, L_ANA, BOGDAN)).rejects.toThrow("Trebuie să fii autentificat într-o agenție activă.");
  await expect(handoff(ANA, L_ANA, BOGDAN, "anon")).rejects.toThrow(/permission denied/);
  expect((await owner(L_ANA)).assigned_to).toBe(ANA);
});
